/**
 * The node classes the stand-in ComfyUI knows, in the shape of the real
 * `/object_info`: lists in both of the forms ComfyUI uses, numbers with
 * their limits, and the model files this pretend installation has. Input
 * names are those of ComfyUI's own nodes. Not a test file itself.
 * @module tests/generate/comfyStubNodes
 */

/** The model files this pretend installation has. */
export const MODELS = {
  checkpoints: ['sd_xl_base_1.0.safetensors', 'v1-5-pruned-emaonly.safetensors'],
  unet: ['wan2.1_t2v_1.3B_fp16.safetensors', 'wan2.1_i2v_480p_14B_fp16.safetensors'],
  clip: ['umt5_xxl_fp8_e4m3fn_scaled.safetensors'],
  vae: ['wan_2.1_vae.safetensors'],
  vision: ['clip_vision_h.safetensors'],
};
const SAMPLERS = [
  'euler',
  'euler_ancestral',
  'dpmpp_2m',
  'dpmpp_2m_sde',
  'dpmpp_sde',
  'ddim',
  'uni_pc',
];
const SCHEDULERS = ['normal', 'karras', 'exponential', 'sgm_uniform', 'simple'];

const int = (/** @type {number} */ min, /** @type {number} */ max) => ['INT', { min, max }];
const float = (/** @type {number} */ min, /** @type {number} */ max) => ['FLOAT', { min, max }];
const list = (/** @type {string[]} */ options) => [options, {}];
const combo = (/** @type {string[]} */ options) => ['COMBO', { options }];
const link = (/** @type {string} */ type) => [type, {}];
const SIZE = { width: int(16, 16384), height: int(16, 16384), batch_size: int(1, 4096) };
const VIDEO = { ...SIZE, length: int(1, 16384) };
const SAMPLED = {
  ...{ model: link('MODEL'), positive: link('CONDITIONING'), negative: link('CONDITIONING') },
  ...{ latent_image: link('LATENT'), steps: int(1, 10000), cfg: float(0, 100) },
  ...{ sampler_name: list(SAMPLERS), scheduler: list(SCHEDULERS) },
};

/** @type {Record<string, { required: Record<string, any[]>, optional?: Record<string, any[]>, output?: boolean }>} */
export const NODES = {
  CheckpointLoaderSimple: { required: { ckpt_name: list(MODELS.checkpoints) } },
  UNETLoader: {
    required: { unet_name: list(MODELS.unet), weight_dtype: list(['default', 'fp8_e4m3fn']) },
  },
  CLIPLoader: {
    required: { clip_name: list(MODELS.clip), type: combo(['stable_diffusion', 'wan', 'flux']) },
    optional: { device: combo(['default', 'cpu']) },
  },
  VAELoader: { required: { vae_name: list(MODELS.vae) } },
  CLIPVisionLoader: { required: { clip_name: list(MODELS.vision) } },
  CLIPVisionEncode: {
    required: {
      clip_vision: link('CLIP_VISION'),
      image: link('IMAGE'),
      crop: list(['center', 'none']),
    },
  },
  CLIPTextEncode: { required: { text: ['STRING', { multiline: true }], clip: link('CLIP') } },
  EmptyLatentImage: { required: SIZE },
  EmptySD3LatentImage: { required: SIZE },
  EmptyHunyuanLatentVideo: { required: VIDEO },
  WanImageToVideo: {
    required: {
      positive: link('CONDITIONING'),
      negative: link('CONDITIONING'),
      vae: link('VAE'),
      ...VIDEO,
    },
    optional: { clip_vision_output: link('CLIP_VISION_OUTPUT'), start_image: link('IMAGE') },
  },
  ModelSamplingSD3: { required: { model: link('MODEL'), shift: float(0, 100) } },
  KSampler: { required: { ...SAMPLED, seed: int(0, 2 ** 64), denoise: float(0, 1) } },
  KSamplerAdvanced: {
    required: {
      ...SAMPLED,
      ...{ add_noise: list(['enable', 'disable']), noise_seed: int(0, 2 ** 64) },
      ...{ start_at_step: int(0, 10000), end_at_step: int(0, 10000) },
      return_with_leftover_noise: list(['disable', 'enable']),
    },
  },
  VAEDecode: { required: { samples: link('LATENT'), vae: link('VAE') } },
  LoadImage: { required: { image: list([]) } },
  CreateVideo: {
    required: { images: link('IMAGE'), fps: float(1, 120) },
    optional: { audio: link('AUDIO') },
  },
  SaveImage: { required: { images: link('IMAGE'), filename_prefix: ['STRING', {}] }, output: true },
  SaveVideo: {
    required: {
      video: link('VIDEO'),
      filename_prefix: ['STRING', {}],
      format: combo(['auto', 'mp4']),
      codec: combo(['auto', 'h264']),
    },
    output: true,
  },
};

/**
 * @returns {Record<string, object>} What `/object_info` answers
 */
export function objectInfo() {
  return Object.fromEntries(
    Object.entries(NODES).map(([name, node]) => [
      name,
      {
        input: { required: node.required, ...(node.optional && { optional: node.optional }) },
        ...{ name, display_name: name, output_node: node.output === true, category: 'stand-in' },
      },
    ]),
  );
}

/**
 * The options of a list input, in either of the two shapes ComfyUI uses.
 * @param {any[]} spec
 * @returns {string[]|null} null when the input is not a list
 */
export const optionsOf = (spec) =>
  Array.isArray(spec[0]) ? spec[0] : spec[0] === 'COMBO' ? spec[1].options : null;
