import { fixture, expect } from '@open-wc/testing';
import './theme-swatch.js';

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));
const STUDIO = {
  bg: '#161616',
  surface: '#212121',
  text: '#e8e8e8',
  accent: '#4a8df8',
  clipVideo: '#3b82f6',
  clipAudio: '#10b981',
  clipImage: '#f59e0b',
};
/** The custom properties the stylesheet paints the parts with. */
const painted = (el) => {
  const style = el.querySelector('.theme-swatch-box').style;
  return Object.fromEntries([...style].map((name) => [name, style.getPropertyValue(name)]));
};

describe('theme-swatch', () => {
  it('gives its parts the colours of the theme', async () => {
    const el = await fixture(`<theme-swatch></theme-swatch>`);
    el.colors = STUDIO;
    await frame();
    expect(painted(el)).to.deep.equal({
      '--theme-swatch-bg': '#161616',
      '--theme-swatch-surface': '#212121',
      '--theme-swatch-text': '#e8e8e8',
      '--theme-swatch-accent': '#4a8df8',
      '--theme-swatch-video': '#3b82f6',
      '--theme-swatch-audio': '#10b981',
      '--theme-swatch-image': '#f59e0b',
    });
    expect(el.querySelector('.theme-swatch-surface').textContent).to.equal('Aa');
    expect(el.querySelectorAll('.theme-swatch-clips i').length).to.equal(3);
  });

  it('is a picture: hidden from a screen reader, the name stands beside it', async () => {
    const el = await fixture(`<theme-swatch></theme-swatch>`);
    await frame();
    expect(el.querySelector('.theme-swatch-box').getAttribute('aria-hidden')).to.equal('true');
    expect(el.querySelector('button, a, input')).to.equal(null);
  });

  it('follows a change of colours, and drops the ones a theme no longer gives', async () => {
    const el = await fixture(`<theme-swatch></theme-swatch>`);
    el.colors = STUDIO;
    await frame();
    el.colors = { bg: '#fdf6e3', text: '#586e75' };
    await frame();
    const style = el.querySelector('.theme-swatch-box').style;
    expect(style.getPropertyValue('--theme-swatch-bg')).to.equal('#fdf6e3');
    expect(style.getPropertyValue('--theme-swatch-accent')).to.equal('');
  });

  it('puts nothing into a style that is not a colour', async () => {
    const el = await fixture(`<theme-swatch></theme-swatch>`);
    el.colors = { bg: 'url(//example.com/x.png)', text: 'red; position: fixed', accent: '#abc' };
    await frame();
    const style = el.querySelector('.theme-swatch-box').style;
    expect(style.getPropertyValue('--theme-swatch-bg')).to.equal('');
    expect(style.getPropertyValue('--theme-swatch-text')).to.equal('');
    expect(style.getPropertyValue('--theme-swatch-accent')).to.equal('#abc');
  });

  it('has a larger size for looking at one theme', async () => {
    const el = await fixture(`<theme-swatch size="lg"></theme-swatch>`);
    await frame();
    expect(el.size).to.equal('lg');
    expect(el.getAttribute('size')).to.equal('lg');
  });
});
