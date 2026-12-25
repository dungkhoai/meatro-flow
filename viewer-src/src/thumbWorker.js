// Thu nhỏ ảnh chụp ở luồng riêng: giải nén một ảnh 1080×2400 tốn ~10 MB bộ nhớ, sơ đồ có hàng trăm ảnh thì đơ.
// Ảnh nhỏ (webp, vài chục KB) giữ trong Cache Storage để lần mở sau có ngay.
const CACHE = 'mflow-thumbs-1';

async function make(url, width) {
  const key = `${url}${url.includes('?') ? '&' : '?'}tw=${width}`;
  // Mở qua IP LAN (http) thì không có Cache Storage: vẫn thu nhỏ, chỉ là không giữ lại.
  const cache = self.caches ? await caches.open(CACHE).catch(() => null) : null;
  const hit = await cache?.match(key);
  if (hit) return hit.blob();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const src = await res.blob();
  const full = await createImageBitmap(src);
  const w = Math.min(width, full.width), h = Math.max(1, Math.round((full.height * w) / full.width));
  const canvas = new OffscreenCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(full, 0, 0, w, h);
  full.close();
  const blob = await canvas.convertToBlob({ type: 'image/webp', quality: 0.85 });
  if (cache) {
    await cache.delete(key, { ignoreSearch: true }); // ảnh phiên bản cũ của cùng file
    await cache.put(key, new Response(blob, { headers: { 'content-type': blob.type } })).catch(() => {});
  }
  return blob;
}

self.onmessage = async ({ data: { id, url, width } }) => {
  try { self.postMessage({ id, blob: await make(url, width) }); } catch (e) { self.postMessage({ id, error: e.message }); }
};
