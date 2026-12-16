import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import vm from 'node:vm';
import { staleFiles } from '../../../scripts/build-themes.js';
import { BUILTIN_THEMES, THEME_TABLE } from './builtin/index.js';
import { bootScript, pageWith, themeFiles } from './generated.js';
import { STORED, pickTheme } from './preference.js';
import { fakeMatchMedia, fakeRoot, fakeStorage } from './testPage.js';
import { THEME_TOKENS } from './variables.js';

const SRC = new URL('../../', import.meta.url).pathname;
const read = (path) => readFileSync(join(SRC, path), 'utf8');

/** Every file under src/ the browser may load, the vendored ones aside. */
function sources(dir = '') {
  return readdirSync(join(SRC, dir), { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'vendor' ? [] : sources(path);
    return /\.(css|js|html)$/.test(entry.name) && !entry.name.endsWith('.test.js') ? [path] : [];
  });
}

/** The script at the top of the page, as the page holds it. */
const script = () => /<script data-theme-boot>([\s\S]*?)<\/script>/.exec(read('index.html'))[1];

/** Run the page's boot script against a stand-in page. */
function boot(stored, look) {
  const root = fakeRoot();
  const context = {
    localStorage: fakeStorage(stored),
    matchMedia: fakeMatchMedia(look),
    document: { documentElement: root },
    console: { warn: () => {} },
  };
  vm.runInNewContext(script(), context);
  return root;
}

describe('the generated files', () => {
  it('are up to date with the theme data — run node scripts/build-themes.js', () => {
    assert.deepEqual(staleFiles(), []);
  });

  it('are a stylesheet a theme, each within the size a file may have', () => {
    const files = themeFiles();
    for (const theme of BUILTIN_THEMES) {
      const sheet = files[`src/styles/themes/${theme.id}.css`];
      assert.ok(sheet.includes(`[data-theme='${theme.id}'] {`), theme.id);
      for (const token of THEME_TOKENS)
        assert.ok(sheet.includes(`  ${token}: `), `${theme.id} ${token}`);
      assert.ok(sheet.trimEnd().split('\n').length <= 150, `${theme.id}.css is too long`);
    }
    const gathered = files['src/styles/themes.css'];
    assert.match(
      gathered,
      /@import '\.\/themes\/daylight\.css';\n@import '\.\/themes\/studio\.css';/,
    );
    assert.match(files['src/styles/themes/daylight.css'], /\n:root,\n\[data-theme='daylight'\] \{/);
    assert.equal((gathered.match(/@import/g) || []).length, BUILTIN_THEMES.length);
  });

  it('are in the page: the stylesheet, and the boot script before anything that could delay it', () => {
    const html = read('index.html');
    const sheet = html.indexOf('<link rel="stylesheet" href="/styles/themes.css" />');
    const at = html.indexOf('<script data-theme-boot>');
    assert.ok(sheet > html.indexOf('/styles/tokens.css'), 'the themes after the tokens');
    assert.ok(at > 0 && at < html.indexOf('rel="stylesheet"'), 'before every stylesheet');
    assert.ok(at < html.indexOf('</head>') && at < html.indexOf('<script type="module"'));
    assert.equal(html.includes(bootScript()), true, 'as the build writes it');
  });

  it("fill only the page's boot script, and say when there is none to fill", () => {
    const page =
      '<head>\n  <title>x</title>\n  <script data-theme-boot></script>\n  <link />\n</head>';
    const filled = pageWith(page);
    assert.ok(
      filled.startsWith('<head>\n  <title>x</title>\n  <script data-theme-boot>\n    // Generated'),
    );
    assert.ok(filled.endsWith('  </script>\n  <link />\n</head>'));
    assert.equal(pageWith(filled), filled, 'filling again changes nothing');
    assert.equal(pageWith('<head></head>'), '<head></head>');
  });
});

describe('the boot script', () => {
  it('follows the system while nothing is chosen', () => {
    assert.deepEqual(boot({}, { dark: false }).attrs, {
      'data-theme': 'daylight',
      'data-scheme': 'light',
    });
    assert.deepEqual(boot({}, { dark: true }).attrs, {
      'data-theme': 'studio',
      'data-scheme': 'dark',
    });
    for (const dark of [true, false]) {
      const high = boot({ [STORED.state]: { theme: 'system' } }, { dark, contrast: true });
      assert.deepEqual(high.attrs, { 'data-theme': 'contrast', 'data-scheme': 'dark' });
    }
  });

  it('shows a chosen built-in theme whatever the system asks for', () => {
    for (const theme of BUILTIN_THEMES) {
      const root = boot(
        { [STORED.state]: { theme: theme.id } },
        { dark: theme.scheme === 'light' },
      );
      assert.deepEqual(root.attrs, { 'data-theme': theme.id, 'data-scheme': theme.scheme });
      assert.deepEqual(root.custom(), [], 'its stylesheet is in the page');
      assert.equal(root.props.get('color-scheme'), theme.scheme);
    }
  });

  it('reads the light and dark of older versions as Daylight and Studio', () => {
    assert.equal(
      boot({ [STORED.state]: { theme: 'light' } }, { dark: true }).attrs['data-theme'],
      'daylight',
    );
    assert.equal(
      boot({ [STORED.state]: { theme: 'dark' } }, { dark: false }).attrs['data-theme'],
      'studio',
    );
  });

  it('paints a library theme from what the browser kept of it', () => {
    const kept = {
      id: 'mine',
      scheme: 'light',
      variables: { '--color-bg': '#fdf6e3', '--shadow-sm': '0 1px 2px rgb(0 0 0 / 5%)' },
    };
    const root = boot({ [STORED.state]: { theme: 'mine' }, [STORED.theme]: kept }, { dark: true });
    assert.deepEqual(root.attrs, { 'data-theme': 'mine', 'data-scheme': 'light' });
    assert.deepEqual(root.custom(), Object.entries(kept.variables));
    assert.equal(
      root.props.get('color-scheme'),
      'light',
      'the empty page is light before any stylesheet',
    );
  });

  it("lets the system's theme stand in for a library theme it does not have", () => {
    const other = { id: 'other', scheme: 'light', variables: { '--color-bg': '#ffffff' } };
    const root = boot({ [STORED.state]: { theme: 'mine' }, [STORED.theme]: other }, { dark: true });
    assert.deepEqual(root.attrs, { 'data-theme': 'studio', 'data-scheme': 'dark' });
    assert.deepEqual(root.custom(), []);
  });

  it('survives whatever is stored, and sets nothing that is not a colour or a shadow', () => {
    const odd = {
      id: 'mine',
      scheme: 'dark',
      variables: { '--color-bg': 'url(//x)', color: 'red', '--color-x': 7, '--color-text': '#fff' },
    };
    const root = boot({ [STORED.state]: { theme: 'mine' }, [STORED.theme]: odd }, { dark: false });
    assert.deepEqual(root.custom(), [['--color-text', '#fff']]);
    for (const theme of ['constructor', '__proto__', 7, null, { id: 'studio' }, ['studio']]) {
      assert.equal(
        boot({ [STORED.state]: { theme } }, { dark: true }).attrs['data-theme'],
        'studio',
      );
    }
    const broken = { getItem: () => '{not json', setItem: () => {} };
    const context = {
      localStorage: broken,
      matchMedia: fakeMatchMedia({}),
      console: { warn: () => {} },
    };
    context.document = { documentElement: fakeRoot() };
    vm.runInNewContext(script(), context);
    assert.equal(context.document.documentElement.attrs['data-theme'], 'daylight');
  });

  it('decides as the app does', () => {
    const kept = { id: 'mine', scheme: 'light', variables: { '--color-bg': '#fdf6e3' } };
    for (const theme of ['system', 'light', 'dark', 'midnight', 'paper', 'mine', 'gone', '']) {
      for (const look of [{ dark: true }, { dark: false }, { dark: false, contrast: true }]) {
        const system = { dark: Boolean(look.dark), contrast: Boolean(look.contrast) };
        const picked = pickTheme(theme, system, THEME_TABLE, kept);
        const root = boot({ [STORED.state]: { theme }, [STORED.theme]: kept }, look);
        assert.deepEqual(
          root.attrs,
          { 'data-theme': picked.id, 'data-scheme': picked.scheme },
          theme,
        );
      }
    }
  });
});

describe('the scheme, not the dark theme', () => {
  it('is what stylesheets and scripts key on: nothing asks for data-theme="dark" or "light"', () => {
    const asks =
      /data-theme\s*[~|^$*]?=\s*\\?["']?(dark|light)\b|dataset\.theme\s*===?\s*["'](dark|light)/;
    const found = sources().filter((path) => asks.test(read(path)));
    assert.deepEqual(found, []);
    assert.match(read('styles/app.css'), /\[data-scheme='dark'\] \{\n {2}color-scheme: dark;/);
  });
});
