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
