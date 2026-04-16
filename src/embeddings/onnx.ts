import { normalize } from "../utils/serialization.js";
import { log, logError } from "../utils/telemetry.js";

type Pipeline = (texts: string[], options?: Record<string, unknown>) => Promise<{ data: Float32Array; dims: number[] }>;

let pipeline: Pipeline | null = null;
let initPromise: Promise<void> | null = null;
let initFailed = false;
let lastError: string | null = null;

export const EMBEDDING_DIMS = 384;

async function initPipeline(): Promise<void> {
  try {
    log("embeddings", "Loading transformers pipeline...");
    const { pipeline: createPipeline } = await import("@huggingface/transformers");
    const pipe = await createPipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2", {
      dtype: "fp32",
    });

    pipeline = async (texts: string[]) => {
      const result = await pipe(texts, { pooling: "mean", normalize: true });
      return { data: result.data as Float32Array, dims: result.dims as number[] };
    };

    log("embeddings", "Pipeline ready");
  } catch (err) {
    initFailed = true;
    lastError = String(err);
    logError("embeddings", `Failed to init pipeline: ${err}`);
  }
}

/**
 * Lazily initialize the embedding pipeline.
 * Call this early if you want to pre-warm, but it's also called automatically by embed().
 */
export async function ensurePipeline(): Promise<boolean> {
  if (pipeline) return true;
  if (initFailed) return false;

  if (!initPromise) {
    initPromise = initPipeline();
  }
  await initPromise;
  return pipeline !== null;
}

/**
 * Embed a single text, returning a normalized 384-dim Float32Array.
 * Returns null if the pipeline is unavailable (graceful fallback).
 */
export async function embed(text: string): Promise<Float32Array | null> {
  const ready = await ensurePipeline();
  if (!ready || !pipeline) return null;

  try {
    const result = await pipeline([text]);
    const vec = new Float32Array(result.data.buffer, result.data.byteOffset, EMBEDDING_DIMS);
    return normalize(vec);
  } catch (err) {
    logError("embeddings", `Embed failed: ${err}`);
    return null;
  }
}

/**
 * Embed multiple texts in a batch.
 */
export async function embedBatch(texts: string[]): Promise<(Float32Array | null)[]> {
  const ready = await ensurePipeline();
  if (!ready || !pipeline) return texts.map(() => null);

  try {
    const result = await pipeline(texts);
    const vectors: (Float32Array | null)[] = [];
    for (let i = 0; i < texts.length; i++) {
      const offset = i * EMBEDDING_DIMS;
      const vec = new Float32Array(EMBEDDING_DIMS);
      for (let j = 0; j < EMBEDDING_DIMS; j++) {
        vec[j] = result.data[offset + j];
      }
      vectors.push(normalize(vec));
    }
    return vectors;
  } catch (err) {
    logError("embeddings", `Batch embed failed: ${err}`);
    return texts.map(() => null);
  }
}

export function isEmbeddingReady(): boolean {
  return pipeline !== null;
}

export function getEmbeddingError(): string | null {
  return lastError;
}
