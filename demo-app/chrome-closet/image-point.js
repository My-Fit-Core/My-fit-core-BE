// 사진 요소 안의 클릭을 원본 기준 0~1 좌표로 바꾼다.
globalThis.closetImagePoint = function (image, event) {
  const rect = image.getBoundingClientRect();
  const css = getComputedStyle(image);
  if (!rect.width || !rect.height || !image.naturalWidth || !image.naturalHeight) return null;

  // 회전·반전된 사진은 사각형만으로 원본 좌표를 복원할 수 없다.
  for (let node = image; node instanceof Element; node = node.parentElement) {
    const transform = getComputedStyle(node);
    if (transform.rotate && transform.rotate !== 'none') return null;
    if (transform.scale && transform.scale !== 'none') return null;
    if (transform.transform !== 'none') {
      const matrix = new DOMMatrixReadOnly(transform.transform);
      if (!matrix.is2D || matrix.b || matrix.c || matrix.a <= 0 || matrix.d <= 0) return null;
    }
  }
  const inset = side => parseFloat(css['border' + side + 'Width']) + parseFloat(css['padding' + side]);
  const left = inset('Left'), top = inset('Top');
  const boxWidth = image.offsetWidth - left - inset('Right');
  const boxHeight = image.offsetHeight - top - inset('Bottom');
  if (boxWidth <= 0 || boxHeight <= 0) return null;
  let width = boxWidth, height = boxHeight, dx = 0, dy = 0;
  if (css.objectFit !== 'fill') {
    const contain = Math.min(boxWidth / image.naturalWidth, boxHeight / image.naturalHeight);
    const cover = Math.max(boxWidth / image.naturalWidth, boxHeight / image.naturalHeight);
    const scale = {contain, cover, none: 1, 'scale-down': Math.min(1, contain)}[css.objectFit];
    const position = css.objectPosition.split(' ');
    if (!scale || position.length !== 2 || !position.every(v => /^-?[\d.]+%$/.test(v))) return null;
    width = image.naturalWidth * scale;
    height = image.naturalHeight * scale;
    dx = (boxWidth - width) * parseFloat(position[0]) / 100;
    dy = (boxHeight - height) * parseFloat(position[1]) / 100;
  }
  const clickX = (event.clientX - rect.left) * image.offsetWidth / rect.width;
  const clickY = (event.clientY - rect.top) * image.offsetHeight / rect.height;
  const x = (clickX - left - dx) / width, y = (clickY - top - dy) / height;
  return x >= 0 && x < 1 && y >= 0 && y < 1 ? {x, y} : null;
};
