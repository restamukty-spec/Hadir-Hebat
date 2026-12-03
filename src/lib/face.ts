import type { Account } from '../types/models';

const photoDescriptorCache = new Map<string, number[]>();

function l2Normalize(vec: number[]): number[] {
  let sumSq = 0;
  for (let i = 0; i < vec.length; i++) sumSq += vec[i] * vec[i];
  const norm = Math.sqrt(sumSq) || 1;
  return vec.map((v) => Number((v / norm).toFixed(6)));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (!a.length || !b.length || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  if (!denom) return 0;
  return Math.max(0, Math.min(1, dot / denom));
}

export interface LiveFaceDetectionResult {
  detected: boolean;
  centered: boolean;
  reason: string;
  descriptor: number[];
  box?: { x: number; y: number; width: number; height: number };
}

/**
 * Detects whether a live human face is present & centered in the webcam frame.
 * Uses Chromium's FaceDetector API when available, with a deterministic
 * YCbCr skin-tone + facial edge-energy + luminance variance fallback for all browsers.
 */
export async function detectLiveFaceInVideo(
  video: HTMLVideoElement
): Promise<LiveFaceDetectionResult> {
  const vw = video.videoWidth || 0;
  const vh = video.videoHeight || 0;
  if (!vw || !vh || video.readyState < 2) {
    return { detected: false, centered: false, reason: 'Menunggu feed kamera...', descriptor: [] };
  }

  // Try native Chromium FaceDetector API first
  const WinAny = window as unknown as {
    FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
      detect: (src: CanvasImageSource) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
    };
  };

  let nativeBox: { x: number; y: number; width: number; height: number } | undefined;
  let nativeChecked = false;
  if (WinAny.FaceDetector) {
    try {
      const detector = new WinAny.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
      const faces = await detector.detect(video);
      nativeChecked = true;
      if (faces.length > 0) {
        const b = faces[0].boundingBox;
        nativeBox = { x: b.x, y: b.y, width: b.width, height: b.height };
      }
    } catch {
      nativeChecked = false;
    }
  }

  // Analyze center oval region on a small offscreen canvas
  const sw = 120;
  const sh = 90;
  const work = document.createElement('canvas');
  work.width = sw;
  work.height = sh;
  const ctx = work.getContext('2d');
  if (!ctx) {
    return { detected: false, centered: false, reason: 'Canvas tidak tersedia.', descriptor: [] };
  }
  ctx.drawImage(video, 0, 0, sw, sh);
  const data = ctx.getImageData(0, 0, sw, sh).data;

  // Oval region in center: cx = 60, cy = 43, rx = 24, ry = 32
  const cx = sw * 0.5;
  const cy = sh * 0.48;
  const rx = sw * 0.2;
  const ry = sh * 0.35;

  let ovalCount = 0;
  let skinCount = 0;
  let lumSum = 0;
  let lumSqSum = 0;
  let edgeSum = 0;

  for (let y = 4; y < sh - 4; y++) {
    for (let x = 4; x < sw - 4; x++) {
      const dx = (x - cx) / rx;
      const dy = (y - cy) / ry;
      if (dx * dx + dy * dy <= 1.0) {
        const idx = (y * sw + x) * 4;
        const r = data[idx];
        const g = data[idx + 1];
        const b = data[idx + 2];
        const Y = 0.299 * r + 0.587 * g + 0.114 * b;
        const Cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const Cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

        ovalCount++;
        lumSum += Y;
        lumSqSum += Y * Y;

        if (Y > 45 && Y < 240 && Cb >= 75 && Cb <= 132 && Cr >= 130 && Cr <= 178) {
          skinCount++;
        }

        // Local vertical & horizontal contrast (facial features: eyes, nose, mouth)
        const rightIdx = (y * sw + (x + 1)) * 4;
        const downIdx = ((y + 1) * sw + x) * 4;
        const yRight = 0.299 * data[rightIdx] + 0.587 * data[rightIdx + 1] + 0.114 * data[rightIdx + 2];
        const yDown = 0.299 * data[downIdx] + 0.587 * data[downIdx + 1] + 0.114 * data[downIdx + 2];
        edgeSum += Math.abs(Y - yRight) + Math.abs(Y - yDown);
      }
    }
  }

  const meanLum = lumSum / (ovalCount || 1);
  const variance = lumSqSum / (ovalCount || 1) - meanLum * meanLum;
  const stdDev = Math.sqrt(Math.max(0, variance));
  const skinRatio = skinCount / (ovalCount || 1);
  const meanEdge = edgeSum / (ovalCount || 1);

  // Compute cropped descriptor for stability + matching
  const cropSize = Math.min(vw, vh) * 0.68;
  const sx = nativeBox
    ? Math.max(0, Math.min(vw - nativeBox.width, nativeBox.x - nativeBox.width * 0.15))
    : (vw - cropSize) / 2;
  const sy = nativeBox
    ? Math.max(0, Math.min(vh - nativeBox.height, nativeBox.y - nativeBox.height * 0.15))
    : (vh - cropSize) / 2.2;
  const sSize = nativeBox
    ? Math.min(vw, vh, Math.max(nativeBox.width, nativeBox.height) * 1.3)
    : cropSize;

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = 64;
  cropCanvas.height = 64;
  const cropCtx = cropCanvas.getContext('2d');
  if (cropCtx) {
    cropCtx.drawImage(video, sx, sy, sSize, sSize, 0, 0, 64, 64);
  }
  const descriptor = cropCtx ? extractDescriptorFromCanvas(cropCanvas) : [];

  if (nativeChecked) {
    if (!nativeBox) {
      return { detected: false, centered: false, reason: 'Posisikan wajah di tengah bingkai', descriptor };
    }
    const faceCenterX = nativeBox.x + nativeBox.width / 2;
    const faceCenterY = nativeBox.y + nativeBox.height / 2;
    const isCentered =
      nativeBox.width >= vw * 0.16 &&
      Math.abs(faceCenterX - vw / 2) <= vw * 0.25 &&
      Math.abs(faceCenterY - vh / 2) <= vh * 0.28;
    return {
      detected: true,
      centered: isCentered,
      reason: isCentered ? 'Wajah terdeteksi' : 'Dekatkan & pusatkan wajah ke tengah bingkai',
      descriptor,
      box: nativeBox,
    };
  }

  if (meanLum < 38) {
    return { detected: false, centered: false, reason: 'Pencahayaan terlalu gelap', descriptor };
  }
  if (stdDev < 12 || meanEdge < 5.5) {
    return { detected: false, centered: false, reason: 'Arahkan wajah ke kamera', descriptor };
  }
  if (skinRatio < 0.22) {
    return { detected: false, centered: false, reason: 'Posisikan wajah di dalam bingkai oval', descriptor };
  }

  return {
    detected: true,
    centered: true,
    reason: 'Wajah terdeteksi',
    descriptor,
  };
}

async function detectFaceCrop(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  sw: number,
  sh: number
): Promise<{ sx: number; sy: number; size: number }> {
  // Use Chromium FaceDetector API on Windows Edge/Chrome if available
  const WinAny = window as unknown as {
    FaceDetector?: new (opts?: { fastMode?: boolean; maxDetectedFaces?: number }) => {
      detect: (src: CanvasImageSource) => Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
    };
  };
  if (WinAny.FaceDetector) {
    try {
      const detector = new WinAny.FaceDetector({ fastMode: true, maxDetectedFaces: 1 });
      const faces = await detector.detect(source);
      if (faces.length > 0) {
        const box = faces[0].boundingBox;
        const pad = Math.max(box.width, box.height) * 0.15;
        const size = Math.min(sw, sh, Math.max(box.width, box.height) + pad * 2);
        const sx = Math.max(0, Math.min(sw - size, box.x - pad));
        const sy = Math.max(0, Math.min(sh - size, box.y - pad));
        return { sx, sy, size };
      }
    } catch {
      // Fallback to center crop
    }
  }
  const size = Math.min(sw, sh) * 0.68;
  return {
    sx: (sw - size) / 2,
    sy: (sh - size) / 2.2,
    size,
  };
}

/**
 * Computes a deterministic 128-dimension normalized face feature descriptor
 * (8x8 zero-mean luminance + 8x8 local gradient magnitude) for fast in-browser matching.
 */
export function extractDescriptorFromCanvas(canvas: HTMLCanvasElement): number[] {
  const size = 64;
  const work = document.createElement('canvas');
  work.width = size;
  work.height = size;
  const ctx = work.getContext('2d');
  if (!ctx) return [];
  ctx.drawImage(canvas, 0, 0, size, size);
  const imgData = ctx.getImageData(0, 0, size, size).data;

  // Grayscale buffer
  const gray = new Float32Array(size * size);
  let mean = 0;
  for (let i = 0; i < size * size; i++) {
    const g = 0.299 * imgData[i * 4] + 0.587 * imgData[i * 4 + 1] + 0.114 * imgData[i * 4 + 2];
    gray[i] = g;
    mean += g;
  }
  mean /= size * size;

  const grid = 8;
  const cell = size / grid;
  const lumFeatures: number[] = [];
  const gradFeatures: number[] = [];

  for (let gy = 0; gy < grid; gy++) {
    for (let gx = 0; gx < grid; gx++) {
      let lumSum = 0;
      let gradSum = 0;
      let count = 0;
      for (let y = gy * cell; y < (gy + 1) * cell; y++) {
        for (let x = gx * cell; x < (gx + 1) * cell; x++) {
          const idx = y * size + x;
          lumSum += gray[idx] - mean;
          const right = x + 1 < size ? gray[idx + 1] : gray[idx];
          const down = y + 1 < size ? gray[idx + size] : gray[idx];
          gradSum += Math.abs(right - gray[idx]) + Math.abs(down - gray[idx]);
          count++;
        }
      }
      lumFeatures.push(lumSum / (count * 128));
      gradFeatures.push(gradSum / (count * 128));
    }
  }

  return l2Normalize([...lumFeatures, ...gradFeatures]);
}

export async function captureFaceFromVideo(video: HTMLVideoElement): Promise<{
  facePhotoBase64: string;
  faceEmbedding: number[];
}> {
  const vw = video.videoWidth || 640;
  const vh = video.videoHeight || 480;
  const { sx, sy, size } = await detectFaceCrop(video, vw, vh);

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = 320;
  cropCanvas.height = 320;
  const ctx = cropCanvas.getContext('2d');
  if (!ctx) throw new Error('Gagal mengakses canvas webcam.');
  ctx.drawImage(video, sx, sy, size, size, 0, 0, 320, 320);

  const faceEmbedding = extractDescriptorFromCanvas(cropCanvas);
  const dataUrl = cropCanvas.toDataURL('image/jpeg', 0.78);
  const facePhotoBase64 = dataUrl.replace(/^data:image\/\w+;base64,/, '');
  return { facePhotoBase64, faceEmbedding };
}

async function getDescriptorFromBase64(key: string, base64: string): Promise<number[] | null> {
  if (!base64) return null;
  const cached = photoDescriptorCache.get(key);
  if (cached) return cached;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = 320;
      c.height = 320;
      const ctx = c.getContext('2d');
      if (!ctx) {
        resolve(null);
        return;
      }
      const s = Math.min(img.width, img.height);
      const sx = (img.width - s) / 2;
      const sy = (img.height - s) / 2;
      ctx.drawImage(img, sx, sy, s, s, 0, 0, 320, 320);
      const desc = extractDescriptorFromCanvas(c);
      photoDescriptorCache.set(key, desc);
      resolve(desc);
    };
    img.onerror = () => resolve(null);
    img.src = base64.startsWith('data:') ? base64 : `data:image/jpeg;base64,${base64}`;
  });
}

export async function findBestFaceMatch(
  probeEmbedding: number[],
  enrolledStudents: Account[],
  threshold = 0.78
): Promise<{ student: Account; score: number } | null> {
  let bestStudent: Account | null = null;
  let bestScore = 0;

  for (const s of enrolledStudents) {
    if (!s.faceEnrolled || !s.active) continue;
    let score = 0;

    if (Array.isArray(s.faceEmbedding) && s.faceEmbedding.length === probeEmbedding.length) {
      score = cosineSimilarity(probeEmbedding, s.faceEmbedding);
    }
    if (s.facePhotoBase64) {
      const photoDesc = await getDescriptorFromBase64(s.id, s.facePhotoBase64);
      if (photoDesc) {
        const photoScore = cosineSimilarity(probeEmbedding, photoDesc);
        score = Math.max(score, photoScore);
      }
    }

    if (score > bestScore) {
      bestScore = score;
      bestStudent = s;
    }
  }

  if (bestStudent && bestScore >= threshold) {
    return { student: bestStudent, score: Number(bestScore.toFixed(4)) };
  }
  return null;
}

export function fileToCompressedBase64(file: File, maxWidth = 720, quality = 0.76): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        resolve(dataUrl.replace(/^data:image\/\w+;base64,/, ''));
      };
      img.onerror = () => reject(new Error('Format gambar tidak valid.'));
      img.src = String(reader.result);
    };
    reader.onerror = () => reject(new Error('Gagal membaca file.'));
    reader.readAsDataURL(file);
  });
}

export function normalizeImageSrc(base64OrUrl: string): string {
  if (!base64OrUrl) return '';
  if (base64OrUrl.startsWith('data:') || base64OrUrl.startsWith('http')) return base64OrUrl;
  return `data:image/jpeg;base64,${base64OrUrl}`;
}
