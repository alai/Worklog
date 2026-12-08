// Standard minification only. Never rename top-level identifiers or object properties.
const vm = require('node:vm');
const acorn = require('acorn');
const postcss = require('postcss');
const terser = require('terser');
const CleanCSS = require('clean-css');
const { minify: minifyHTML } = require('html-minifier-terser');

function parts(html) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)];
  if (scripts.length !== 1 || styles.length !== 1 || (html.match(/<script\b/gi) || []).length !== 1 || /<link\b[^>]*\brel=["']?stylesheet/i.test(html)) {
    throw new Error('Expected exactly one inline script and stylesheet');
  }
  return { js: scripts[0][1], css: styles[0][1] };
}

function validate(html) {
  const { js, css } = parts(html);
  new vm.Script(js);
  acorn.parse(js, { ecmaVersion: 2020 });
  postcss.parse(css);
  if (!/<!--[^]*?Copyright \(c\) \d{4} The Worklog authors[^]*?Released under the MIT License\.[^]*?-->/.test(html)) throw new Error('MIT notice missing');
}

function toolVersions() {
  const versions = {};
  for (const [name, version] of Object.entries(require('./package.json').devDependencies)) {
    if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('Build dependency must use an exact version: ' + name);
    const installed = require(name + '/package.json').version;
    if (installed !== version) throw new Error(`${name}: expected ${version}, found ${installed}. Run npm ci.`);
    versions[name] = installed;
  }
  return versions;
}

async function standardMinify(html) {
  validate(html);
  const { js, css } = parts(html);
  const notice = html.match(/<!--\s*Worklog[\s\S]*?-->/)[0];
  // Preserve the copyright/license paragraph, remove the obsolete "not minified" description.
  const license = notice.split('\n\n')[0] + '\n-->\n';
  const result = await terser.minify(js, {
    compress: { defaults: true, ecma: 5, toplevel: false, passes: 1,
      unsafe: false, unsafe_arrows: false, unsafe_methods: false,
      arrows: false, drop_console: false, drop_debugger: false },
    mangle: { toplevel: false, properties: false, safari10: true },
    format: { ecma: 5, ascii_only: false, inline_script: true,
      comments: /@license|@preserve|copyright|\bMIT\b/i },
    safari10: true
  });
  const style = new CleanCSS({
    level: { 1: { roundingPrecision: false, normalizeUrls: false, removeQuotes: false }, 2: false },
    rebase: false, inline: ['none']
  }).minify(css);
  if (style.errors.length || style.warnings.length) throw new Error('CSS minification: ' + [...style.errors, ...style.warnings].join('\n'));
  const output = await minifyHTML(html.replace(notice, license)
    .replace(/<style>[\s\S]*?<\/style>/, () => '<style>' + style.styles + '</style>')
    .replace(/<script>[\s\S]*?<\/script>/, () => '<script>' + result.code + '</script>'), {
    removeComments: true, ignoreCustomComments: [/Copyright \(c\) \d{4} The Worklog authors/],
    collapseWhitespace: true, conservativeCollapse: true,
    removeAttributeQuotes: false, removeOptionalTags: false,
    removeEmptyAttributes: false, removeRedundantAttributes: false,
    collapseBooleanAttributes: false, decodeEntities: false,
    minifyJS: false, minifyCSS: false, sortAttributes: false, sortClassName: false
  });
  validate(output);
  return output;
}

module.exports = { parts, validate, standardMinify, toolVersions };
