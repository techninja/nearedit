import { fixture, expect } from '@open-wc/testing';
import { resetConnected } from '#utils/generateUi/connected.js';
import { NO_COMFY, NO_NARRATION, serverRoutes } from '#utils/generateUi/testkit.js';
import { mockApi, settle } from '#utils/ui/testing/mockApi.js';
import './generate-connected.js';

const rows = (el) =>
  [...el.querySelectorAll('li[data-id]')].map((row) => [
    row.dataset.id,
    row.dataset.on,
    row.querySelector('.generate-connected-text').textContent,
  ]);

describe('generate-connected', () => {
  let api;
  const serve = (has) => {
    api?.restore();
    api = mockApi(serverRoutes(has));
  };
  beforeEach(() => {
    resetConnected();
    serve({ comfy: false, speech: false });
  });
  afterEach(() => api.restore());

  it('says plainly that nothing is connected, each generator with the server’s reason', async () => {
    const el = await fixture(`<generate-connected></generate-connected>`);
    await settle();
    expect(el.querySelector('.generate-connected-summary').textContent).to.contain(
      'Nothing that generates is connected',
    );
    expect(rows(el)).to.deep.equal([
      ['comfyui', 'false', NO_COMFY],
      ['ollama', 'false', 'Ollama does not answer at http://127.0.0.1:11434'],
      ['speech-kokoro', 'false', 'No model at /data/models/kokoro: run npm run install-speech'],
    ]);
    const groups = [...el.querySelectorAll('.generate-connected-group')];
    expect(groups.map((g) => g.textContent)).to.deep.equal(['Pictures and video', 'Narration']);
    const guide = el.querySelector('.generate-connected-guide').textContent;
    expect(guide).to.contain('docs/app-spec/GENERATE-SETUP.md');
    expect(guide).to.contain('npm run install-speech');
  });

  it('asks the server to look again, and shows what is there then', async () => {
    const el = await fixture(`<generate-connected></generate-connected>`);
    await settle();
    serve({ comfy: true, speech: true });
    el.querySelector('.generate-connected-check').click();
    await settle();
    expect(api.calls[0].query).to.deep.equal({ fresh: '' });
    expect(rows(el)).to.deep.equal([
      ['comfyui', 'true', 'makes pictures and video — ComfyUI 0.3 — a test card'],
      ['ollama', 'false', 'Ollama does not answer at http://127.0.0.1:11434'],
      ['kokoro', 'true', '2 voices — Kokoro v1.0 on the processor'],
    ]);
    expect(el.querySelector('.generate-connected-summary').textContent).to.equal(
      'Connected: ComfyUI, Kokoro (built in).',
    );
  });

  it('copes with a server that has no narration, and with one that cannot be asked', async () => {
    serve({ comfy: true, speech: 'missing' });
    const el = await fixture(`<generate-connected></generate-connected>`);
    await settle();
    expect(rows(el).at(-1)).to.deep.equal(['speech', 'false', NO_NARRATION]);
    api.restore();
    api = mockApi({ 'GET /api/generate/status': [500, { error: 'The server is unwell' }] });
    el.querySelector('.generate-connected-check').click();
    await settle();
    expect(el.querySelector('.generate-connected-summary').textContent).to.equal(
      'The server could not be asked what is connected: The server is unwell',
    );
    expect(rows(el)).to.deep.equal([]);
  });
});
