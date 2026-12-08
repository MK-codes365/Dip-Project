/**
 * Classical Digital Image Processing (DIP) Algorithms & Quality Metrics
 * =====================================================================
 * Pure, exact mathematical implementations of classical spatial interpolation
 * kernels and standard full-reference image quality metrics (MSE, PSNR, SSIM).
 *
 * Used both for classical DIP comparison baselines and quantitative ground-truth
 * evaluation (never as a silent fallback for neural inference).
 */

/**
 * Clamp numeric value to [0, 255] integer byte range.
 */
function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

/**
 * Nearest-Neighbor (Zero-Order Hold) Upsampling
 */
export function upscaleNearest(imageData, scaleFactor = 4) {
  const { width, height, data } = imageData;
  const outW = width * scaleFactor;
  const outH = height * scaleFactor;
  const out = new Uint8ClampedArray(outW * outH * 4);

  for (let y = 0; y < outH; y++) {
    const srcY = Math.min(height - 1, Math.floor(y / scaleFactor));
    for (let x = 0; x < outW; x++) {
      const srcX = Math.min(width - 1, Math.floor(x / scaleFactor));
      const srcIdx = (srcY * width + srcX) * 4;
      const dstIdx = (y * outW + x) * 4;
      out[dstIdx] = data[srcIdx];
      out[dstIdx + 1] = data[srcIdx + 1];
      out[dstIdx + 2] = data[srcIdx + 2];
      out[dstIdx + 3] = data[srcIdx + 3];
    }
  }

  return new ImageData(out, outW, outH);
}

/**
 * Bilinear Interpolation Upsampling
 */
export function upscaleBilinear(imageData, scaleFactor = 4) {
  const { width, height, data } = imageData;
  const outW = width * scaleFactor;
  const outH = height * scaleFactor;
  const out = new Uint8ClampedArray(outW * outH * 4);

  for (let y = 0; y < outH; y++) {
    const gy = (y + 0.5) / scaleFactor - 0.5;
    const y0 = Math.max(0, Math.min(height - 1, Math.floor(gy)));
    const y1 = Math.max(0, Math.min(height - 1, y0 + 1));
    const dy = Math.max(0, Math.min(1, gy - y0));

    for (let x = 0; x < outW; x++) {
      const gx = (x + 0.5) / scaleFactor - 0.5;
      const x0 = Math.max(0, Math.min(width - 1, Math.floor(gx)));
      const x1 = Math.max(0, Math.min(width - 1, x0 + 1));
      const dx = Math.max(0, Math.min(1, gx - x0));

      const i00 = (y0 * width + x0) * 4;
      const i10 = (y0 * width + x1) * 4;
      const i01 = (y1 * width + x0) * 4;
      const i11 = (y1 * width + x1) * 4;
      const dstIdx = (y * outW + x) * 4;

      const w00 = (1 - dx) * (1 - dy);
      const w10 = dx * (1 - dy);
      const w01 = (1 - dx) * dy;
      const w11 = dx * dy;

      for (let c = 0; c < 4; c++) {
        out[dstIdx + c] = clampByte(
          data[i00 + c] * w00 +
          data[i10 + c] * w10 +
          data[i01 + c] * w01 +
          data[i11 + c] * w11
        );
      }
    }
  }

  return new ImageData(out, outW, outH);
}

/**
 * Keys Cubic Convolution Kernel (a = -0.5, Catmull-Rom / standard bicubic)
 */
function cubicKernel(t, a = -0.5) {
  const x = Math.abs(t);
  if (x <= 1) {
    return (a + 2) * x * x * x - (a + 3) * x * x + 1;
  }
  if (x < 2) {
    return a * x * x * x - 5 * a * x * x + 8 * a * x - 4 * a;
  }
  return 0;
}

/**
 * True 4x4-tap Bicubic Convolution Interpolation
 */
export function upscaleBicubic(imageData, scaleFactor = 4) {
  const { width, height, data } = imageData;
  const outW = width * scaleFactor;
  const outH = height * scaleFactor;
  const out = new Uint8ClampedArray(outW * outH * 4);

  for (let y = 0; y < outH; y++) {
    const gy = (y + 0.5) / scaleFactor - 0.5;
    const iy = Math.floor(gy);
    const wy = [
      cubicKernel(gy - (iy - 1)),
      cubicKernel(gy - iy),
      cubicKernel(gy - (iy + 1)),
      cubicKernel(gy - (iy + 2)),
    ];

    for (let x = 0; x < outW; x++) {
      const gx = (x + 0.5) / scaleFactor - 0.5;
      const ix = Math.floor(gx);
      const wx = [
        cubicKernel(gx - (ix - 1)),
        cubicKernel(gx - ix),
        cubicKernel(gx - (ix + 1)),
        cubicKernel(gx - (ix + 2)),
      ];

      let r = 0, g = 0, b = 0, a = 0;
      let wSum = 0;

      for (let m = 0; m < 4; m++) {
        const sy = Math.max(0, Math.min(height - 1, iy - 1 + m));
        const km = wy[m];
        for (let n = 0; n < 4; n++) {
          const sx = Math.max(0, Math.min(width - 1, ix - 1 + n));
          const w = km * wx[n];
          const srcIdx = (sy * width + sx) * 4;
          r += data[srcIdx] * w;
          g += data[srcIdx + 1] * w;
          b += data[srcIdx + 2] * w;
          a += data[srcIdx + 3] * w;
          wSum += w;
        }
      }

      const invW = wSum !== 0 ? 1 / wSum : 1;
      const dstIdx = (y * outW + x) * 4;
      out[dstIdx] = clampByte(r * invW);
      out[dstIdx + 1] = clampByte(g * invW);
      out[dstIdx + 2] = clampByte(b * invW);
      out[dstIdx + 3] = clampByte(a * invW);
    }
  }

  return new ImageData(out, outW, outH);
}

/**
 * Downsample ImageData by integer scaleFactor using box/area-averaged bicubic
 * approximation for ground-truth DIP degradation experiments.
 */
export function downsampleBicubic(imageData, scaleFactor = 4) {
  const { width, height } = imageData;
  const targetW = Math.max(8, Math.floor(width / scaleFactor));
  const targetH = Math.max(8, Math.floor(height / scaleFactor));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = width;
  srcCanvas.height = height;
  srcCanvas.getContext('2d').putImageData(imageData, 0, 0);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = targetW;
  dstCanvas.height = targetH;
  const ctx = dstCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(srcCanvas, 0, 0, targetW, targetH);

  return ctx.getImageData(0, 0, targetW, targetH);
}

/**
 * Crop ImageData to exact dimensions (top-left aligned).
 */
export function cropImageData(imageData, targetWidth, targetHeight) {
  const { width, height, data } = imageData;
  const w = Math.min(width, targetWidth);
  const h = Math.min(height, targetHeight);
  const out = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    const srcStart = (y * width) * 4;
    const dstStart = (y * w) * 4;
    out.set(data.subarray(srcStart, srcStart + w * 4), dstStart);
  }

  return new ImageData(out, w, h);
}

/**
 * Convert RGB [0..255] ImageData to normalized Y (luminance, BT.709) array in [0, 1].
 */
function toLuminanceArray(imageData) {
  const { width, height, data } = imageData;
  const n = width * height;
  const yArr = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    yArr[i] = (0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]) / 255.0;
  }
  return yArr;
}

/**
 * Compute full-reference DIP metrics (MSE, PSNR RGB, PSNR Y-channel, SSIM Y-channel)
 * matching standard super-resolution evaluation protocols.
 */
export function computeImageMetrics(testImageData, refImageData) {
  const w = Math.min(testImageData.width, refImageData.width);
  const h = Math.min(testImageData.height, refImageData.height);
  const test = (testImageData.width === w && testImageData.height === h)
    ? testImageData
    : cropImageData(testImageData, w, h);
  const ref = (refImageData.width === w && refImageData.height === h)
    ? refImageData
    : cropImageData(refImageData, w, h);

  const n = w * h;
  let sqErrRgb = 0;
  for (let i = 0; i < n; i++) {
    const p = i * 4;
    const dr = test.data[p] - ref.data[p];
    const dg = test.data[p + 1] - ref.data[p + 1];
    const db = test.data[p + 2] - ref.data[p + 2];
    sqErrRgb += dr * dr + dg * dg + db * db;
  }
  const mseRgb = sqErrRgb / (n * 3);
  const psnrRgb = mseRgb === 0 ? Infinity : 10 * Math.log10((255 * 255) / mseRgb);

  // Y-channel PSNR and Windowed SSIM (11x11 Gaussian window, matching model/utils/metrics.py)
  const y1 = toLuminanceArray(test);
  const y2 = toLuminanceArray(ref);

  let sqErrY = 0;
  for (let i = 0; i < n; i++) {
    const d = y1[i] - y2[i];
    sqErrY += d * d;
  }
  const mseY = sqErrY / n;
  const psnrY = mseY === 0 ? Infinity : 10 * Math.log10(1.0 / mseY);

  const ssimY = computeWindowedSSIM(y1, y2, w, h);

  return {
    mse: Number(mseRgb.toFixed(2)),
    psnrRgb: Number.isFinite(psnrRgb) ? Number(psnrRgb.toFixed(2)) : 99.99,
    psnrY: Number.isFinite(psnrY) ? Number(psnrY.toFixed(2)) : 99.99,
    ssimY: Number(ssimY.toFixed(4)),
  };
}

/**
 * 11x11 Gaussian-weighted SSIM (sigma = 1.5, K1 = 0.01, K2 = 0.03, L = 1.0)
 */
function computeWindowedSSIM(y1, y2, width, height) {
  const winSize = 11;
  const half = 5;
  const sigma = 1.5;

  const kernel1D = new Float64Array(winSize);
  let kSum = 0;
  for (let i = 0; i < winSize; i++) {
    const d = i - half;
    const v = Math.exp(-(d * d) / (2 * sigma * sigma));
    kernel1D[i] = v;
    kSum += v;
  }
  for (let i = 0; i < winSize; i++) kernel1D[i] /= kSum;

  const C1 = 0.01 * 0.01;
  const C2 = 0.03 * 0.03;

  // Separable 2D Gaussian filter helper
  const blur = (arr) => {
    const tmp = new Float64Array(width * height);
    const out = new Float64Array(width * height);

    for (let y = 0; y < height; y++) {
      const rowOff = y * width;
      for (let x = 0; x < width; x++) {
        let acc = 0;
        for (let k = -half; k <= half; k++) {
          const sx = Math.max(0, Math.min(width - 1, x + k));
          acc += arr[rowOff + sx] * kernel1D[k + half];
        }
        tmp[rowOff + x] = acc;
      }
    }

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        let acc = 0;
        for (let k = -half; k <= half; k++) {
          const sy = Math.max(0, Math.min(height - 1, y + k));
          acc += tmp[sy * width + x] * kernel1D[k + half];
        }
        out[y * width + x] = acc;
      }
    }
    return out;
  };

  const n = width * height;
  const y1Sq = new Float64Array(n);
  const y2Sq = new Float64Array(n);
  const y1y2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    y1Sq[i] = y1[i] * y1[i];
    y2Sq[i] = y2[i] * y2[i];
    y1y2[i] = y1[i] * y2[i];
  }

  const mu1 = blur(y1);
  const mu2 = blur(y2);
  const sigma1SqMap = blur(y1Sq);
  const sigma2SqMap = blur(y2Sq);
  const sigma12Map = blur(y1y2);

  let ssimSum = 0;
  for (let i = 0; i < n; i++) {
    const mu1Sq = mu1[i] * mu1[i];
    const mu2Sq = mu2[i] * mu2[i];
    const mu12 = mu1[i] * mu2[i];
    const s1Sq = Math.max(0, sigma1SqMap[i] - mu1Sq);
    const s2Sq = Math.max(0, sigma2SqMap[i] - mu2Sq);
    const s12 = sigma12Map[i] - mu12;

    const num = (2 * mu12 + C1) * (2 * s12 + C2);
    const den = (mu1Sq + mu2Sq + C1) * (s1Sq + s2Sq + C2);
    ssimSum += num / den;
  }

  return ssimSum / n;
}

/**
 * Create absolute pixel error heatmap ImageData between test and reference images.
 */
export function createErrorHeatmap(testImageData, refImageData, gain = 5.0) {
  const w = Math.min(testImageData.width, refImageData.width);
  const h = Math.min(testImageData.height, refImageData.height);
  const out = new Uint8ClampedArray(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tIdx = (y * testImageData.width + x) * 4;
      const rIdx = (y * refImageData.width + x) * 4;
      const oIdx = (y * w + x) * 4;

      const err =
        (Math.abs(testImageData.data[tIdx] - refImageData.data[rIdx]) +
          Math.abs(testImageData.data[tIdx + 1] - refImageData.data[rIdx + 1]) +
          Math.abs(testImageData.data[tIdx + 2] - refImageData.data[rIdx + 2])) /
        3;

      const v = Math.min(255, Math.round(err * gain));
      // Viridis-like thermal ramp: dark blue -> cyan -> yellow -> red
      out[oIdx] = v > 128 ? 255 : Math.round(v * 1.9);
      out[oIdx + 1] = v < 128 ? Math.round(v * 1.5) : Math.max(0, 255 - (v - 128) * 2);
      out[oIdx + 2] = Math.max(0, 180 - v);
      out[oIdx + 3] = 255;
    }
  }

  return new ImageData(out, w, h);
}
