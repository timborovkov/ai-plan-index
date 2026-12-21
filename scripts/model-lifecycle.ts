export const supersededModels: readonly string[] = [
  "GPT-6 Astra",
  "GPT-6.2 Astra",
  "GPT-5.6 Sol",
  "GPT-6 Sol",
  "GPT-6.1 Sol",
  "GPT-5.6 Terra",
  "GPT-5.6 Luna",
  "Claude Opus 4.8",
  "Claude Opus 5",
  "Opus 4.8",
  "Opus 5",
  "Claude Opus 5.5",
  "Opus 5.5",
  "Claude Sonnet 4.6",
  "Claude Sonnet 5",
  "Sonnet 5",
  "Claude Sonnet 5.5",
  "Sonnet 5.5",
  "Claude Fable 5",
  "Claude Fable 5.1",
  "Fable 5",
  "Fable 5.1",
  "Grok 4.5",
  "Grok 4.6",
  "GLM-5.2",
  "GLM-5.3",
  "MiniMax M3",
  "Gemini 3.5 Flash",
  "Gemini 3.6 Flash",
  "Gemini 3.7 Flash",
  "Gemini 3.1 Pro Preview",
  "DeepSeek V4 Flash",
  "DeepSeek V4.1 Flash 1017",
  "Muse Spark 1.1",
  "Muse Spark 1.2",
  "Qwen 3.8 Max",
  "Qwen3.8 Max",
  "Qwen3.8-Max-0902",
  "Hy4 Preview",
  "Inkling Small",
];

export const currentLineModels: readonly string[] = [
  "GPT-6.3 Astra",
  "GPT-6.2 Sol",
  "GPT-6.1 Terra",
  "GPT-6 Luna",
  "Claude Opus 5.6",
  "Opus 5.6",
  "Claude Sonnet 5.6",
  "Sonnet 5.6",
  "Claude Haiku 5.5",
  "Haiku 5.5",
  "Claude Fable 5.2",
  "Fable 5.2",
  "Grok 4.7",
  "GLM 5.4",
  "GLM-5.4",
  "GLM-5.3 Flash",
  "GLM-5.3-Flash",
  "MiniMax M4",
  "MiniMax M3.1 Flash",
  "Gemini 3.8 Flash",
  "Gemini 3.1 Pro",
  "Gemini 4 Neon",
  "Gemini 4 Hydrogen",
  "Gemini 4 Carbon",
  "Gemini 4 Argon",
  "Kimi K3",
  "Kimi K3.1 Pro",
  "DeepSeek V4.1 Flash 1214",
  "Muse Spark 1.3",
  "Qwen4 Max",
  "Qwen4-Max",
  "Hy4",
  "Inkling Small 2",
];

export function isSupersededModel(model: string) {
  return supersededModels.includes(model);
}

export function historicalSnapshotForNewRow(model: string) {
  return isSupersededModel(model) ? { historicalSnapshot: true as const } : {};
}

export function modelLifecycleError(
  rows: { model: string; historicalSnapshot?: boolean }[],
  label: string,
) {
  for (const model of supersededModels) {
    const hits = rows.filter((row) => row.model === model);
    if (hits.length && hits.some((row) => !row.historicalSnapshot))
      return label + ": " + model + " rows must be historical snapshots";
  }
  if (
    rows.some(
      (row) => currentLineModels.includes(row.model) && row.historicalSnapshot,
    )
  )
    return label + ": current model lines must remain current snapshots";
  return null;
}

export function assertBenchmarkLifecycle(
  rows: { model: string; historicalSnapshot?: boolean }[],
  label: string,
) {
  const error = modelLifecycleError(rows, label);
  if (error) throw new Error(error);
}
