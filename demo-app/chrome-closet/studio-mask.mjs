// 밝고 균일한 배경에서 의류 분할이 놓친 부분을 찾는다.
// 보정 후보를 추가할 수 있는 사진만 마스크를 반환한다.
export function studioMask(rgba, width, height, ids, gridWidth, gridHeight, label, point) {
  const border = [];
  for (let x = 0; x < width; x++) border.push(x, (height - 1) * width + x);
  for (let y = 1; y < height - 1; y++) border.push(y * width, y * width + width - 1);
  const background = [0, 1, 2].map(c => {
    const values = border.map(i => rgba[i * 4 + c]).sort((a,b) => a - b);
    return values[Math.floor(values.length / 2)];
  });
  if (Math.min(...background) < 165) return null;
  function distance(i) {
    const p = i * 4;
    return Math.max(Math.abs(background[0] - rgba[p]), Math.abs(background[1] - rgba[p+1]), Math.abs(background[2] - rgba[p+2]));
  }
  if (border.filter(i => distance(i) <= 18).length < border.length * 0.93) return null;

  const size = width * height, foreground = new Uint8Array(size);
  const targetX = (point?.x ?? 0.5) * width, targetY = (point?.y ?? 0.5) * height;
  let seed = -1, nearest = Infinity, labelArea = 0;
  function isTarget(x,y) {
    return ids[Math.floor(y * gridHeight / height) * gridWidth + Math.floor(x * gridWidth / width)] === label;
  }
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      foreground[i] = distance(i) > 32 ? 1 : 0;
      if (!isTarget(x,y)) continue;
      labelArea++;
      if (!foreground[i]) continue;
      const score = (x - targetX) ** 2 + (y - targetY) ** 2;
      if (score < nearest) { nearest = score; seed = i; }
    }
  }
  if (seed < 0) return null;
  const queue = new Int32Array(size), mask = new Uint8Array(size);
  let end = 0, overlap = 0;
  function visit(i) {
    if (!foreground[i] || mask[i]) return;
    mask[i] = 1;
    queue[end++] = i;
  }
  visit(seed);
  for (let n = 0; n < end; n++) {
    const i = queue[n], x = i % width, y = Math.floor(i / width);
    // 배경과 이어지거나 사진에 잘린 물체에는 보정 후보를 만들지 않는다.
    if (x === 0 || y === 0 || x === width - 1 || y === height - 1) return null;
    if (isTarget(x,y)) overlap++;
    visit(i - 1); visit(i + 1); visit(i - width); visit(i + width);
  }
  if (end < size * 0.04 || end > size * 0.8) return null;
  if (overlap < labelArea * 0.65 || overlap < end * 0.4) return null;
  return mask;
}
