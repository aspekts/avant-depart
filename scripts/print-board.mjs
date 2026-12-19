// Run from repo root with node scripts/print-board.mjs path/to/sheet.png
import sharp from "sharp";
const sheet = sharp(process.argv[2]);
const {width, height} = await sheet.metadata();
const bayer = [0,8,2,10,12,4,14,6,3,11,1,9,15,7,13,5];
const split = Math.round(height * 0.57);
for (const [name, top, rows, size] of [
  ["service-van", 0, split, 600],
  ["return-ticket", split, height - split, 960],
]) {
  const crop = await sheet.clone().extract({left:0, top, width, height:rows}).png().toBuffer();
  const {data, info} = await sharp(crop).trim({threshold:18}).resize(size)
    .ensureAlpha().raw().toBuffer({resolveWithObject:true});
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % size, y = Math.floor(i / 4 / size);
    const tone = (data[i] + 2 * data[i+1] + data[i+2]) / 4;
    const threshold = 66 + 9 * bayer[(y % 4) * 4 + x % 4];
    data.set(tone < threshold ? [12,48,38] : [251,248,232], i);
    data[i+3] = data[i+3] < 128 ? 0 : 255;
  }
  await sharp(data,{raw:info}).webp({lossless:true}).toFile('public/' + name + '.webp');
}
