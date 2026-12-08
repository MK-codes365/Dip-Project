/**
 * VisionUpscale ONNX Runtime Web Inference
 * =========================================
 * Client-side 4x ESRGAN super-resolution using ONNX Runtime Web (WebAssembly).
 *
 * - Runs strictly against /model/visionupscale_4x.onnx (no silent fallbacks).
 * - Uses padded-tile inference (exact inner crop stitching) for seam-free
 *   processing and bounded memory on arbitrary input resolutions.
 * - Uses self-hosted WASM binaries under /wasm/ for offline & COEP compatibility.
 */

import * as ort from 'onnxruntime-web';

ort.env.wasm.simd = true;
ort.env.wasm.numThreads =
  typeof window !== 'undefined' && window.crossOriginIsolated
    ? Math.min(4, navigator.hardwareConcurrency || 4)
    : 1;

export const MODEL_CONFIG = {
  path: import.meta.env.VITE_MODEL_PATH || '/model/visionupscale_4x.onnx',
  scaleFactor: 4,
  defaultTileSize: 96,
  tilePadding: 8,
  channels: 3,
};

let modelSession = null;
let modelLoadPromise = null;
let modelLoadError = null;
let loadedInputName = 'input';
let loadedOutputName = 'output';

/**
 * Load ONNX Runtime Web session for visionupscale_4x.onnx.
 * Throws explicitly if the model file is missing or invalid.
 */
export async function loadModel(onProgress) {
  if (modelSession) {
    return modelSession;
  }
  if (modelLoadPromise) {
    return modelLoadPromise;
  }

  modelLoadPromise = (async () => {
    try {
      if (onProgress) {
        onProgress({ status: 'loading', progress: 10, message: 'Fetching ESRGAN ONNX model...' });
      }

      // Verify model is actually an ONNX binary rather than an SPA HTML fallback
      const headResp = await fetch(MODEL_CONFIG.path, { method: 'HEAD' });
      if (!headResp.ok) {
        throw new Error(
          `ONNX model not found at ${MODEL_CONFIG.path} (HTTP ${headResp.status}).`
        );
      }
      const contentType = (headResp.headers.get('content-type') || '').toLowerCase();
      if (contentType.includes('text/html')) {
        throw new Error(
          `Expected binary ONNX model at ${MODEL_CONFIG.path}, received HTML instead.`
        );
      }

      if (onProgress) {
        onProgress({ status: 'loading', progress: 35, message: 'Initializing WebAssembly runtime...' });
      }

      const sessionOptions = {
        executionProviders: ['wasm'],
        graphOptimizationLevel: 'all',
        enableCpuMemArena: true,
        enableMemPattern: true,
        executionMode: 'sequential',
      };

      const session = await ort.InferenceSession.create(MODEL_CONFIG.path, sessionOptions);
      loadedInputName = session.inputNames?.[0] || 'input';
      loadedOutputName = session.outputNames?.[0] || 'output';
      modelSession = session;
      modelLoadError = null;

      if (onProgress) {
        onProgress({ status: 'loaded', progress: 100, message: 'ESRGAN model ready' });
      }

      return session;
    } catch (error) {
      modelSession = null;
      modelLoadError = error.message || 'Failed to load ONNX model';
      if (onProgress) {
        onProgress({ status: 'error', error: modelLoadError });
      }
      throw error;
    } finally {
      modelLoadPromise = null;
    }
  })();

  return modelLoadPromise;
}

export function isModelLoaded() {
  return modelSession !== null;
}

export function getModelError() {
  return modelLoadError;
}

/**
 * Convert RGBA ImageData to NCHW float32 tensor normalized to [0, 1].
 */
function preprocessImage(imageData) {
  const { width, height, data } = imageData;
  const planeSize = height * width;
  const tensorData = new Float32Array(3 * planeSize);

  for (let i = 0; i < planeSize; i++) {
    const p = i * 4;
    tensorData[i] = data[p] / 255.0;
    tensorData[planeSize + i] = data[p + 1] / 255.0;
    tensorData[2 * planeSize + i] = data[p + 2] / 255.0;
  }

  return new ort.Tensor('float32', tensorData, [1, 3, height, width]);
}

/**
 * Convert NCHW float32 tensor [1, 3, H, W] back to RGBA ImageData.
 */
function postprocessOutput(tensor) {
  const [, , height, width] = tensor.dims;
  const data = tensor.data;
  const planeSize = height * width;
  const imageData = new ImageData(width, height);
  const pixels = imageData.data;

  for (let i = 0; i < planeSize; i++) {
    const r = Math.max(0, Math.min(255, Math.round(data[i] * 255)));
    const g = Math.max(0, Math.min(255, Math.round(data[planeSize + i] * 255)));
    const b = Math.max(0, Math.min(255, Math.round(data[2 * planeSize + i] * 255)));

    const p = i * 4;
    pixels[p] = r;
    pixels[p + 1] = g;
    pixels[p + 2] = b;
    pixels[p + 3] = 255;
  }

  return imageData;
}

async function inferPatch(session, imageData) {
  const inputTensor = preprocessImage(imageData);
  let results = null;
  try {
    results = await session.run({ [loadedInputName]: inputTensor });
    const outputTensor = results[loadedOutputName];
    return postprocessOutput(outputTensor);
  } finally {
    inputTensor.dispose?.();
    if (results) {
      Object.values(results).forEach((t) => t?.dispose?.());
    }
  }
}

function extractRegion(imageData, x, y, w, h) {
  const out = new ImageData(w, h);
  for (let row = 0; row < h; row++) {
    const srcStart = ((y + row) * imageData.width + x) * 4;
    const dstStart = row * w * 4;
    out.data.set(imageData.data.subarray(srcStart, srcStart + w * 4), dstStart);
  }
  return out;
}

function copyCroppedRegion(outputData, tileData, srcX, srcY, copyW, copyH, dstX, dstY) {
  for (let row = 0; row < copyH; row++) {
    const srcStart = ((srcY + row) * tileData.width + srcX) * 4;
    const dstStart = ((dstY + row) * outputData.width + dstX) * 4;
    outputData.data.set(tileData.data.subarray(srcStart, srcStart + copyW * 4), dstStart);
  }
}

/**
 * Run 4x ESRGAN ONNX super-resolution on ImageData.
 * Always uses real neural inference; throws on failure (no fallback).
 */
export async function upscaleImage(imageData, onProgress, options = {}) {
  const session = await loadModel(onProgress);
  const { width, height } = imageData;
  const tileSize = Math.max(32, options.tileSize || MODEL_CONFIG.defaultTileSize);
  const pad = MODEL_CONFIG.tilePadding;
  const scale = MODEL_CONFIG.scaleFactor;
  const signal = options.signal;

  if (onProgress) {
    onProgress({ status: 'processing', progress: 0, message: 'Running ESRGAN neural network...' });
  }

  if (width <= tileSize && height <= tileSize) {
    if (signal?.aborted) throw new Error('Upscaling cancelled');
    const result = await inferPatch(session, imageData);
    if (onProgress) {
      onProgress({ status: 'complete', progress: 100, message: 'ESRGAN 4x complete' });
    }
    return result;
  }

  const outputWidth = width * scale;
  const outputHeight = height * scale;
  const outputData = new ImageData(outputWidth, outputHeight);

  const tilesX = Math.ceil(width / tileSize);
  const tilesY = Math.ceil(height / tileSize);
  const totalTiles = tilesX * tilesY;
  let processed = 0;

  for (let ty = 0; ty < tilesY; ty++) {
    for (let tx = 0; tx < tilesX; tx++) {
      if (signal?.aborted) {
        throw new Error('Upscaling cancelled');
      }

      const coreStartX = tx * tileSize;
      const coreStartY = ty * tileSize;
      const coreEndX = Math.min(coreStartX + tileSize, width);
      const coreEndY = Math.min(coreStartY + tileSize, height);

      const padStartX = Math.max(0, coreStartX - pad);
      const padStartY = Math.max(0, coreStartY - pad);
      const padEndX = Math.min(width, coreEndX + pad);
      const padEndY = Math.min(height, coreEndY + pad);

      const patch = extractRegion(
        imageData,
        padStartX,
        padStartY,
        padEndX - padStartX,
        padEndY - padStartY
      );

      const upscaledPatch = await inferPatch(session, patch);

      copyCroppedRegion(
        outputData,
        upscaledPatch,
        (coreStartX - padStartX) * scale,
        (coreStartY - padStartY) * scale,
        (coreEndX - coreStartX) * scale,
        (coreEndY - coreStartY) * scale,
        coreStartX * scale,
        coreStartY * scale
      );

      processed++;
      if (onProgress) {
        onProgress({
          status: 'processing',
          progress: Math.round((processed / totalTiles) * 98),
          message: `Processing tile ${processed} of ${totalTiles} (ESRGAN ONNX)...`,
        });
      }

      // Yield to UI event loop between tiles
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  if (onProgress) {
    onProgress({ status: 'complete', progress: 100, message: 'ESRGAN 4x complete' });
  }

  return outputData;
}

export function getModelInfo() {
  return {
    loaded: isModelLoaded(),
    error: getModelError(),
    config: MODEL_CONFIG,
  };
}

export default {
  loadModel,
  upscaleImage,
  isModelLoaded,
  getModelInfo,
};
