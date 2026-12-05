import path from "node:path";

export const EMBEDDED_MODEL_ID = "onnx-community/Qwen2.5-0.5B-Instruct";

let generatorPromise = null;

async function getGenerator(cacheDir) {
  if (!generatorPromise) {
    generatorPromise = (async () => {
      const { env, pipeline } = await import("@huggingface/transformers");
      if (cacheDir) {
        env.cacheDir = path.join(cacheDir, "models");
      }
      return pipeline("text-generation", EMBEDDED_MODEL_ID, {
        dtype: "q4"
      });
    })().catch(error => {
      generatorPromise = null;
      throw error;
    });
  }
  return generatorPromise;
}

/**
 * Run a prompt against the embedded local Qwen2.5-0.5B-Instruct model.
 * Downloads and caches the quantized ONNX weights on first use, then runs offline.
 */
export async function runEmbeddedModel(prompt, { cacheDir, maxNewTokens = 1024, json = false } = {}) {
  const generator = await getGenerator(cacheDir);
  const messages = [
    ...(json
      ? [{ role: "system", content: "You are a helpful academic assistant. Respond with valid JSON only, no markdown fences." }]
      : [{ role: "system", content: "You are a helpful academic assistant." }]),
    { role: "user", content: prompt }
  ];
  const output = await generator(messages, {
    max_new_tokens: Math.min(maxNewTokens, 1536),
    temperature: 0.2,
    do_sample: false
  });
  const generated = output?.[0]?.generated_text;
  const text = Array.isArray(generated)
    ? generated[generated.length - 1]?.content || ""
    : typeof generated === "string"
      ? generated
      : "";
  return text.trim();
}
