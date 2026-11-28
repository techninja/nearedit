/**
 * Running a workflow in the stand-in ComfyUI: the messages the real one
 * sends over its socket, in its order — `execution_start`,
 * `execution_cached`, `executing` for each node, `progress` for a sampler,
 * `executed` for the node that saved, `execution_success`, the history
 * entry, then `executing` with no node. Also its ways of failing: a node
 * that raises, a run that is interrupted, a server that forgets the job.
 * Not a test file itself.
 * @module tests/generate/comfyStubRun
 */

import { makeFile } from './comfyStubFile.js';
import { NODES } from './comfyStubNodes.js';

const sleep = (/** @type {number} */ ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * The nodes of a workflow in the order they run: each after what it needs.
 * @param {Record<string, any>} prompt
 * @returns {string[]}
 */
export function runOrder(prompt) {
  /** @type {string[]} */
  const order = [];
  const visit = (/** @type {string} */ id) => {
    if (order.includes(id) || !prompt[id]) return;
    for (const value of Object.values(prompt[id].inputs))
      if (Array.isArray(value)) visit(String(value[0]));
    order.push(id);
  };
  Object.keys(prompt)
    .filter((id) => NODES[prompt[id].class_type].output)
    .forEach(visit);
  return order;
}

/**
 * @typedef {Object} RunHooks
 * @property {(type: string, data: object) => void} send - To the client that queued it
 * @property {() => string} mood - How this run should go wrong, if at all:
 *   `''`, `interrupted`, `vanished`
 * @property {(steps: number) => void} stepped - After each sampler step
 * @property {{ stepMs: number, failAt: string, noOutput: boolean }} behave
 * @property {string} dir
 * @property {number} count
 */

/**
 * Run one queued workflow.
 * @param {string} id - The prompt's id
 * @param {Record<string, any>} prompt
 * @param {RunHooks} hooks
 * @returns {Promise<object|null>} Its history entry; null when the server
 *   forgot the job on the way (a restart)
 */
export async function runPrompt(id, prompt, hooks) {
  const { send, behave } = hooks;
  /** @type {[string, object][]} */
  const messages = [];
  const note = (/** @type {string} */ type, /** @type {object} */ data) => {
    const stamped = { ...data, prompt_id: id, timestamp: Date.now() };
    messages.push([type, stamped]);
    send(type, stamped);
  };
  /** @type {Record<string, object>} */
  const outputs = {};
  const executed = [];
  const entry = (/** @type {boolean} */ ok) => ({
    ...{ prompt: [0, id, prompt, {}, []], outputs },
    ...{ status: { status_str: ok ? 'success' : 'error', completed: ok, messages }, meta: {} },
  });
  note('execution_start', {});
  note('execution_cached', { nodes: [] });
  let steps = 0;
  for (const node of runOrder(prompt)) {
    const { class_type: kind, inputs } = prompt[node];
    const stop = () => ({ node_id: node, node_type: kind, executed });
    send('executing', { node, display_node: node, prompt_id: id });
    if (kind === behave.failAt) {
      const said = 'Allocation on device \nThis error means you ran out of memory on your GPU.';
      const failure = { exception_message: said, exception_type: 'torch.OutOfMemoryError' };
      note('execution_error', { ...stop(), ...failure, traceback: [], current_inputs: {} });
      return entry(false);
    }
    for (let step = 1; step <= (typeof inputs.steps === 'number' ? inputs.steps : 0); step++) {
      await sleep(behave.stepMs);
      if (hooks.mood() === 'vanished') return null;
      if (hooks.mood() === 'interrupted') {
        note('execution_interrupted', stop());
        return entry(false);
      }
      send('progress', { value: step, max: inputs.steps, prompt_id: id, node });
      hooks.stepped(++steps);
    }
    if (hooks.mood() === 'vanished') return null;
    if (NODES[kind].output && !behave.noOutput) {
      const file = await makeFile(prompt, node, hooks.dir, hooks.count);
      outputs[node] =
        kind === 'SaveVideo' ? { images: [file], animated: [true] } : { images: [file] };
      send('executed', { node, display_node: node, output: outputs[node], prompt_id: id });
    }
    executed.push(node);
  }
  note('execution_success', {});
  return entry(true);
}
