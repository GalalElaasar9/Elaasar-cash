/**
 * Compresses an uploaded image File on a Canvas so inventory photos stay lightweight
 * (~30-80 KB instead of multi-megabyte raw phone photos) and safe for Firestore limits.
 */

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error || new Error('Failed to read image'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

export async function compressImageFileToDataUrl(file, options = {}) {
  const {
    maxDimension = 900,
    initialQuality = 0.74,
    minQuality = 0.45,
    maxOutputBytes = 140 * 1024
  } = options;

  const rawDataUrl = await readFileAsDataUrl(file);
  if (!rawDataUrl || typeof document === 'undefined' || typeof Image === 'undefined') {
    return rawDataUrl;
  }

  // Tiny files already below target don't need canvas re-encoding
  if (file.size > 0 && file.size <= 60 * 1024) {
    return rawDataUrl;
  }

  try {
    const img = await loadImageElement(rawDataUrl);
    const origW = img.naturalWidth || img.width || 0;
    const origH = img.naturalHeight || img.height || 0;
    if (!origW || !origH) return rawDataUrl;

    const scale = Math.min(1, maxDimension / Math.max(origW, origH));
    const targetW = Math.max(1, Math.round(origW * scale));
    const targetH = Math.max(1, Math.round(origH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return rawDataUrl;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const mimeType = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    let quality = initialQuality;
    let output = canvas.toDataURL(mimeType, quality);

    // Fallback to JPEG if browser didn't support WebP canvas encoding
    if (!output.startsWith(`data:${mimeType}`)) {
      output = canvas.toDataURL('image/jpeg', quality);
    }

    while (output.length > maxOutputBytes * 1.37 && quality > minQuality) {
      quality = Math.max(minQuality, Number((quality - 0.12).toFixed(2)));
      output = canvas.toDataURL(
        output.startsWith('data:image/webp') ? 'image/webp' : 'image/jpeg',
        quality
      );
      if (quality <= minQuality) break;
    }

    return output.length < rawDataUrl.length ? output : rawDataUrl;
  } catch {
    return rawDataUrl;
  }
}
