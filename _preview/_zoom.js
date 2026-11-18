const path = require('path');
const fs = require('fs');
const { createCanvas, loadImage } = require('@napi-rs/canvas');
const [src, x, y, w, h, out, scale] = process.argv.slice(2);
(async function () {
  const img = await loadImage(src);
  const X = +x, Y = +y, W = Math.min(+w, img.width - X), H = Math.min(+h, img.height - Y);
  const S = +(scale || 3);
  const cv = createCanvas(W * S, H * S);
  const ctx = cv.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, X, Y, W, H, 0, 0, W * S, H * S);
  fs.writeFileSync(path.join(__dirname, out), cv.toBuffer('image/png'));
  console.log(out, img.width, img.height, X, Y, W, H);
})();
