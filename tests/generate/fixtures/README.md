# Workflow fixtures

ComfyUI workflows in API format, for the tests of `nearedit generate import`
and of the stand-in ComfyUI. **None of these files was exported from a
running ComfyUI** — this build has no graphics card.

| File | Where it is from |
| ---- | ---------------- |
| `classic.json` | The graph in ComfyUI's own `script_examples/websockets_api_example.py`, as it is there (API format); only the two prompts are replaced |
| `wan21-t2v.json` | ComfyUI's template `text_to_video_wan.json` (Comfy-Org/workflow_templates), converted here from the editor's format with the widget order of ComfyUI's node definitions |
| `wan21-i2v.json` | The template `image_to_video_wan.json`, converted the same way |
| `wan22-ti2v.json` | The template `video_wan2_2_5B_ti2v.json`, converted the same way |
| `sdxl-refiner.json` | The template `sdxl_simple_example.json` (two advanced samplers), converted the same way; its primitive nodes are written into the inputs they feed, as an export does |
| `flux-schnell.json` | The template `flux_schnell.json`, converted the same way |
| `custom-sampler.json` | Written by hand from ComfyUI's custom-sampler nodes (`SamplerCustomAdvanced`, `RandomNoise`, `BasicGuider`), with one width wired to a primitive |
| `editor-format.json` | A stub of the editor's own format — the file an import must refuse |

Node classes and input names were checked against ComfyUI's source
(`nodes.py`, `comfy_extras/nodes_wan.py`, `nodes_video.py`,
`nodes_hunyuan.py`, `nodes_custom_sampler.py`); the templates' example
prompts are not copied.
