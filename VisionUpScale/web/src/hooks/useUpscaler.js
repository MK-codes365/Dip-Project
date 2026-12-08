/**
 * VisionUpscale React Hook
 * ========================
 * Manages image loading, explicit super-resolution / classical DIP interpolation
 * execution (with zero silent fallbacks), ground-truth DIP benchmarking, and
 * real IndexedDB history persistence.
 */

import { useState, useCallback, useRef } from 'react';
import { loadModel, upscaleImage, isModelLoaded } from '../utils/onnxInference';
import {
  upscaleNearest,
  upscaleBilinear,
  upscaleBicubic,
  downsampleBicubic,
  cropImageData,
  computeImageMetrics,
  createErrorHeatmap,
} from '../utils/dipAlgorithms';
import {
  loadImageFromFile,
  loadImageFromURL,
  imageToImageData,
  imageDataToDataURL,
  downloadImage,
  getImageSize,
  formatFileSize,
} from '../utils/imageProcessing';
import { saveEnhancementRecord, loadAppSettings } from '../utils/storage';

const METHOD_LABELS = {
  esrgan: 'ESRGAN 4x (ONNX)',
  bicubic: 'Bicubic Convolution',
  bilinear: 'Bilinear Interpolation',
  nearest: 'Nearest-Neighbor',
};

export function useUpscaler() {
  const [state, setState] = useState({
    isProcessing: false,
    progress: 0,
    status: 'idle',
    statusMessage: '',
    error: null,
    fileName: '',
    originalImage: null,
    originalImageData: null,
    upscaledImageData: null,
    method: 'esrgan',
    processingTime: 0,
    benchmarkResults: null,
  });

  const abortControllerRef = useRef(null);

  const loadImage = useCallback(async (file) => {
    setState((prev) => ({
      ...prev,
      isProcessing: true,
      status: 'loading',
      statusMessage: 'Loading image...',
      error: null,
      progress: 0,
      benchmarkResults: null,
      upscaledImageData: null,
    }));

    try {
      const img = await loadImageFromFile(file);
      const imageData = imageToImageData(img, 1024);

      setState((prev) => ({
        ...prev,
        fileName: file.name || 'uploaded_image.png',
        originalImage: img,
        originalImageData: imageData,
        upscaledImageData: null,
        benchmarkResults: null,
        isProcessing: false,
        status: 'idle',
        statusMessage: '',
        progress: 0,
      }));

      return { img, imageData };
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isProcessing: false,
        status: 'error',
        error: error.message,
      }));
      throw error;
    }
  }, []);

  const loadSampleImage = useCallback(async (url, label = 'sample.png') => {
    setState((prev) => ({
      ...prev,
      isProcessing: true,
      status: 'loading',
      statusMessage: 'Loading sample image...',
      error: null,
      progress: 0,
      benchmarkResults: null,
      upscaledImageData: null,
    }));

    try {
      const img = await loadImageFromURL(url);
      const imageData = imageToImageData(img, 192);

      setState((prev) => ({
        ...prev,
        fileName: label,
        originalImage: img,
        originalImageData: imageData,
        upscaledImageData: null,
        benchmarkResults: null,
        isProcessing: false,
        status: 'idle',
        statusMessage: '',
        progress: 0,
      }));

      return { img, imageData };
    } catch (error) {
      setState((prev) => ({
        ...prev,
        isProcessing: false,
        status: 'error',
        error: error.message,
      }));
      throw error;
    }
  }, []);

  const runMethod = async (inputData, method, onProgress, signal) => {
    const settings = loadAppSettings();
    switch (method) {
      case 'esrgan':
        if (!isModelLoaded()) {
          await loadModel(onProgress);
        }
        return await upscaleImage(inputData, onProgress, {
          tileSize: settings.tileSize || 96,
          signal,
        });
      case 'bicubic':
        onProgress?.({ status: 'processing', progress: 50, message: 'Applying 16-tap Bicubic kernel...' });
        await new Promise((r) => setTimeout(r, 0));
        return upscaleBicubic(inputData, 4);
      case 'bilinear':
        onProgress?.({ status: 'processing', progress: 50, message: 'Applying Bilinear interpolation...' });
        await new Promise((r) => setTimeout(r, 0));
        return upscaleBilinear(inputData, 4);
      case 'nearest':
        onProgress?.({ status: 'processing', progress: 50, message: 'Applying Nearest-Neighbor scaling...' });
        await new Promise((r) => setTimeout(r, 0));
        return upscaleNearest(inputData, 4);
      default:
        throw new Error(`Unsupported upscaling method: ${method}`);
    }
  };

  /**
   * Upscale the loaded image with the chosen method.
   * Never silently falls back between methods.
   */
  const upscale = useCallback(
    async (method = 'esrgan') => {
      if (!state.originalImageData) {
        throw new Error('No image loaded');
      }

      abortControllerRef.current = new AbortController();
      const startTime = performance.now();

      setState((prev) => ({
        ...prev,
        isProcessing: true,
        status: method === 'esrgan' ? 'loading' : 'processing',
        statusMessage: method === 'esrgan' ? 'Preparing ESRGAN ONNX model...' : 'Interpolating...',
        error: null,
        progress: 0,
        method,
      }));

      try {
        const onProgress = (info) => {
          setState((prev) => ({
            ...prev,
            progress: info.progress ?? prev.progress,
            status: info.status || prev.status,
            statusMessage: info.message || prev.statusMessage,
            error: info.error || null,
          }));
        };

        const upscaledImageData = await runMethod(
          state.originalImageData,
          method,
          onProgress,
          abortControllerRef.current.signal
        );

        const processingTime = Math.round(performance.now() - startTime);

        // Save genuine run to local IndexedDB if enabled
        const settings = loadAppSettings();
        if (settings.autoSaveHistory !== false) {
          const origBytes = await getImageSize(state.originalImageData, 'png');
          const outBytes = await getImageSize(upscaledImageData, 'png');
          const thumbOrig = imageDataToDataURL(state.originalImageData, 'image/jpeg', 0.85);
          const thumbUp = imageDataToDataURL(upscaledImageData, 'image/jpeg', 0.88);

          await saveEnhancementRecord({
            filename: state.fileName || 'image.png',
            originalWidth: state.originalImageData.width,
            originalHeight: state.originalImageData.height,
            upscaledWidth: upscaledImageData.width,
            upscaledHeight: upscaledImageData.height,
            scaleFactor: 4,
            method: METHOD_LABELS[method] || method,
            methodKey: method,
            processingTimeMs: processingTime,
            inputSizeBytes: origBytes,
            outputSizeBytes: outBytes,
            originalDataUrl: thumbOrig,
            upscaledDataUrl: thumbUp,
            metrics: null,
          });
        }

        setState((prev) => ({
          ...prev,
          isProcessing: false,
          status: 'complete',
          statusMessage: 'Enhancement complete',
          progress: 100,
          upscaledImageData,
          processingTime,
        }));

        return upscaledImageData;
      } catch (error) {
        setState((prev) => ({
          ...prev,
          isProcessing: false,
          status: 'error',
          statusMessage: '',
          error: error.message,
        }));
        throw error;
      } finally {
        abortControllerRef.current = null;
      }
    },
    [state.originalImageData, state.fileName]
  );

  /**
   * Run quantitative DIP Ground-Truth Benchmark:
   * 1. Align HR ground-truth dimensions to multiple of 4 (capped at 384px for smooth CPU browser run).
   * 2. Degrade HR -> LR by 4x bicubic downsampling.
   * 3. Reconstruct 4x with Nearest, Bilinear, Bicubic, and ESRGAN ONNX.
   * 4. Measure real MSE, PSNR (RGB & Y), SSIM (Y), and generate error heatmaps.
   */
  const runDipBenchmark = useCallback(
    async (maxHrDim = 320) => {
      if (!state.originalImageData) {
        throw new Error('No image loaded');
      }

      abortControllerRef.current = new AbortController();
      setState((prev) => ({
        ...prev,
        isProcessing: true,
        status: 'loading',
        statusMessage: 'Preparing 4x DIP Ground-Truth Benchmark...',
        error: null,
        progress: 5,
      }));

      try {
        // Prepare HR aligned to multiple of 4
        let hr = state.originalImageData;
        if (hr.width > maxHrDim || hr.height > maxHrDim) {
          const scale = maxHrDim / Math.max(hr.width, hr.height);
          const w4 = Math.max(32, Math.floor((hr.width * scale) / 4) * 4);
          const h4 = Math.max(32, Math.floor((hr.height * scale) / 4) * 4);
          const c = document.createElement('canvas');
          c.width = w4;
          c.height = h4;
          const srcC = document.createElement('canvas');
          srcC.width = hr.width;
          srcC.height = hr.height;
          srcC.getContext('2d').putImageData(hr, 0, 0);
          const ctx = c.getContext('2d');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(srcC, 0, 0, w4, h4);
          hr = ctx.getImageData(0, 0, w4, h4);
        } else {
          const w4 = Math.floor(hr.width / 4) * 4;
          const h4 = Math.floor(hr.height / 4) * 4;
          hr = cropImageData(hr, w4, h4);
        }

        const lr = downsampleBicubic(hr, 4);
        const methods = ['nearest', 'bilinear', 'bicubic', 'esrgan'];
        const entries = [];

        if (!isModelLoaded()) {
          await loadModel((p) =>
            setState((prev) => ({
              ...prev,
              status: p.status,
              progress: Math.round((p.progress || 0) * 0.2),
              statusMessage: p.message || 'Loading ESRGAN ONNX model...',
            }))
          );
        }

        for (let i = 0; i < methods.length; i++) {
          const key = methods[i];
          const t0 = performance.now();
          const out = await runMethod(
            lr,
            key,
            (p) => {
              const base = 20 + i * 20;
              setState((prev) => ({
                ...prev,
                status: 'processing',
                progress: Math.min(98, base + Math.round(((p.progress || 50) / 100) * 18)),
                statusMessage: `Benchmarking ${METHOD_LABELS[key]}...`,
              }));
            },
            abortControllerRef.current.signal
          );
          const elapsed = Math.round(performance.now() - t0);
          const metrics = computeImageMetrics(out, hr);
          const heatmap = createErrorHeatmap(out, hr, 5.0);

          entries.push({
            key,
            label: METHOD_LABELS[key],
            timeMs: elapsed,
            metrics,
            imageUrl: imageDataToDataURL(out, 'image/png'),
            heatmapUrl: imageDataToDataURL(heatmap, 'image/png'),
            imageData: out,
          });
        }

        const esrganEntry = entries.find((e) => e.key === 'esrgan');
        const settings = loadAppSettings();
        if (settings.autoSaveHistory !== false && esrganEntry) {
          const outBytes = await getImageSize(esrganEntry.imageData, 'png');
          const inBytes = await getImageSize(lr, 'png');
          await saveEnhancementRecord({
            filename: `${state.fileName || 'image'} (Benchmark)`,
            originalWidth: lr.width,
            originalHeight: lr.height,
            upscaledWidth: hr.width,
            upscaledHeight: hr.height,
            scaleFactor: 4,
            method: 'ESRGAN 4x (ONNX)',
            methodKey: 'esrgan',
            processingTimeMs: esrganEntry.timeMs,
            inputSizeBytes: inBytes,
            outputSizeBytes: outBytes,
            originalDataUrl: imageDataToDataURL(lr, 'image/jpeg', 0.85),
            upscaledDataUrl: imageDataToDataURL(esrganEntry.imageData, 'image/jpeg', 0.88),
            metrics: esrganEntry.metrics,
          });
        }

        const benchmarkResults = {
          hrWidth: hr.width,
          hrHeight: hr.height,
          lrWidth: lr.width,
          lrHeight: lr.height,
          hrUrl: imageDataToDataURL(hr, 'image/png'),
          lrUrl: imageDataToDataURL(lr, 'image/png'),
          entries,
        };

        setState((prev) => ({
          ...prev,
          isProcessing: false,
          status: 'complete',
          statusMessage: 'DIP Ground-Truth Benchmark complete',
          progress: 100,
          benchmarkResults,
        }));

        return benchmarkResults;
      } catch (error) {
        setState((prev) => ({
          ...prev,
          isProcessing: false,
          status: 'error',
          statusMessage: '',
          error: error.message,
        }));
        throw error;
      } finally {
        abortControllerRef.current = null;
      }
    },
    [state.originalImageData, state.fileName]
  );

  const download = useCallback(
    async (format = 'png', quality = 0.95) => {
      if (!state.upscaledImageData) {
        throw new Error('No upscaled image available');
      }
      const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
      const filename = `visionupscale_${state.method}_4x_${timestamp}.${format}`;
      await downloadImage(state.upscaledImageData, filename, format, quality);
    },
    [state.upscaledImageData, state.method]
  );

  const reset = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    setState({
      isProcessing: false,
      progress: 0,
      status: 'idle',
      statusMessage: '',
      error: null,
      fileName: '',
      originalImage: null,
      originalImageData: null,
      upscaledImageData: null,
      method: 'esrgan',
      processingTime: 0,
      benchmarkResults: null,
    });
  }, []);

  const getStats = useCallback(async () => {
    const stats = {
      original: null,
      upscaled: null,
      improvement: null,
    };

    if (state.originalImageData) {
      const originalSize = await getImageSize(state.originalImageData);
      stats.original = {
        width: state.originalImageData.width,
        height: state.originalImageData.height,
        size: formatFileSize(originalSize),
        pixels: state.originalImageData.width * state.originalImageData.height,
      };
    }

    if (state.upscaledImageData) {
      const upscaledSize = await getImageSize(state.upscaledImageData);
      stats.upscaled = {
        width: state.upscaledImageData.width,
        height: state.upscaledImageData.height,
        size: formatFileSize(upscaledSize),
        pixels: state.upscaledImageData.width * state.upscaledImageData.height,
      };

      if (stats.original) {
        stats.improvement = {
          resolution: `${Math.round(stats.upscaled.pixels / stats.original.pixels)}x`,
          processingTime: state.processingTime,
          method: METHOD_LABELS[state.method] || state.method,
        };
      }
    }

    return stats;
  }, [state.originalImageData, state.upscaledImageData, state.processingTime, state.method]);

  return {
    state,
    loadImage,
    loadSampleImage,
    upscale,
    runDipBenchmark,
    download,
    reset,
    getStats,
    hasOriginalImage: !!state.originalImageData,
    hasUpscaledImage: !!state.upscaledImageData,
    canUpscale: !!state.originalImageData && !state.isProcessing,
    canDownload: !!state.upscaledImageData && !state.isProcessing,
  };
}

export default useUpscaler;
