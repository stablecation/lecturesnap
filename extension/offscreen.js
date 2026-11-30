import { FilesetResolver, ImageSegmenter } from './vendor/vision_bundle.mjs';

let segPromise = null;

function getSegmenter() {
  if (!segPromise) {
    segPromise = (async () => {
      const files = await FilesetResolver.forVisionTasks(chrome.runtime.getURL('vendor/wasm'));
      return ImageSegmenter.createFromOptions(files, {
        baseOptions: { modelAssetPath: chrome.runtime.getURL('vendor/selfie_segmenter.tflite'), delegate: 'CPU' },
        runningMode: 'IMAGE',
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    })();
    segPromise.catch(() => { segPromise = null; });
  }
  return segPromise;
}

function toBase64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

async function segment(dataUrl) {
  const seg = await getSegmenter();
  const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
  const res = seg.segment(bmp);
  const masks = res.confidenceMasks;
  const person = (masks.length > 1 ? masks[1] : masks[0]).getAsFloat32Array();
  const out = new Uint8Array(person.length);
  let sum = 0;
  for (let i = 0; i < person.length; i++) sum += person[i];
  const invert = sum / person.length > 0.85;
  for (let i = 0; i < person.length; i++) out[i] = Math.round((invert ? 1 - person[i] : person[i]) * 255);
  masks.forEach((m) => m.close());
  const w = bmp.width, h = bmp.height;
  bmp.close();
  return { mask: toBase64(out), w, h };
}

chrome.runtime.onMessage.addListener((msg, _sender, send) => {
  if (msg.target !== 'offscreen' || msg.type !== 'segment') return;
  segment(msg.dataUrl).then(send).catch((e) => send({ error: String(e.message || e) }));
  return true;
});
