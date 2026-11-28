import { fixture, expect } from '@open-wc/testing';
import { store } from 'hybrids';
import AppState, { APP_STATE_KEY } from '#store/AppState.js';
import { applyTheme } from '#utils/ui/theme.js';
import './theme-toggle.js';

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const systemDark = matchMedia('(prefers-color-scheme: dark)').matches;
/** The system's two themes: what shows while nothing is chosen, and the other one. */
const [own, other] = systemDark ? ['studio', 'daylight'] : ['daylight', 'studio'];
const schemeOf = { studio: 'dark', daylight: 'light' };
const root = document.documentElement;
const saved = () => JSON.parse(localStorage.getItem(APP_STATE_KEY)).theme;

describe('theme-toggle', () => {
  beforeEach(() => {
    localStorage.removeItem(APP_STATE_KEY);
    store.clear(AppState);
    applyTheme('system');
  });

  it('offers the scheme that is not showing', async () => {
    const el = await fixture(`<theme-toggle></theme-toggle>`);
    await frame();
    const button = el.querySelector('button');
    expect(button.getAttribute('aria-label')).to.equal(`Switch to the ${schemeOf[other]} theme`);
  });

  it("switches to the system's other theme and stores the choice", async () => {
    const el = await fixture(`<theme-toggle></theme-toggle>`);
    await frame();
    el.querySelector('button').click();
    await frame();
    expect(root.getAttribute('data-theme')).to.equal(other);
    expect(root.getAttribute('data-scheme')).to.equal(schemeOf[other]);
    expect(saved()).to.equal(other);
    expect(el.querySelector('button').getAttribute('aria-label')).to.equal(
      `Switch to the ${schemeOf[own]} theme`,
    );
  });

  it('goes back to following the system on the second press', async () => {
    const el = await fixture(`<theme-toggle></theme-toggle>`);
    await frame();
    el.querySelector('button').click();
    await frame();
    el.querySelector('button').click();
    await frame();
    expect(saved()).to.equal('system');
    expect(root.getAttribute('data-theme')).to.equal(own);
    expect(root.getAttribute('data-scheme')).to.equal(schemeOf[own]);
  });

  it('leaves a chosen theme of the other scheme for the system pair', async () => {
    await store.set(AppState, { theme: systemDark ? 'paper' : 'midnight' });
    const el = await fixture(`<theme-toggle></theme-toggle>`);
    await frame();
    expect(el.querySelector('button').getAttribute('aria-label')).to.equal(
      `Switch to the ${schemeOf[own]} theme`,
    );
    el.querySelector('button').click();
    await frame();
    expect(saved()).to.equal('system');
    expect(root.getAttribute('data-theme')).to.equal(own);
  });
});
