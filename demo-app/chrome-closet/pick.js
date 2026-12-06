(() => {
  globalThis.stopClosetPicker?.();
  const hint = document.createElement('div');
  hint.textContent = '웹 옷장　·　옷 이미지를 클릭하세요　　Esc 취소';
  hint.style.cssText = 'all:initial;position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:2147483647;background:#252528;color:white;padding:12px 16px;border-radius:24px;font:14px system-ui;pointer-events:none';
  const frame = document.createElement('div');
  frame.style.cssText = 'all:initial;position:fixed;display:none;z-index:2147483646;border:3px solid #0066c7;box-sizing:border-box;pointer-events:none';
  document.documentElement.append(frame,hint);
  const controller = new AbortController();
  const options = { capture:true, signal:controller.signal };
  function stop() {
    controller.abort();
    hint.remove();
    frame.remove();
    delete globalThis.stopClosetPicker;
  }
  globalThis.stopClosetPicker = stop;
  function hit(e) {
    const pathImage = e.composedPath().find(node => node instanceof HTMLImageElement);
    return pathImage || document.elementsFromPoint(e.clientX,e.clientY).find(node => node instanceof HTMLImageElement);
  }
  function listedAttributes(imageUrl) {
    // 여러 상품이 한 페이지에 있으면 클릭한 사진과 일치하는 상품 표기만 사용한다.
    function absolute(value) {
      try { return new URL(value, location.href).href; } catch { return ''; }
    }
    const materials=new Set(), colors=new Set();
    function visit(entry) {
      if (!entry || typeof entry!=='object') return;
      if (Array.isArray(entry)) {entry.forEach(visit);return;}
      if (entry['@graph']) visit(entry['@graph']);
      const types=[entry['@type']].flat();
      if (types.includes('ProductGroup')) visit(entry.hasVariant);
      if (!types.includes('Product')) return;
      const urls=[entry.image].flat().map(im=>typeof im==='string'?im:im?.contentUrl||im?.url);
      if (!urls.some(u=>typeof u==='string' && absolute(u)===imageUrl)) return;
      const material=[entry.material].flat().filter(v=>typeof v==='string' && v.trim()).join(', ').trim();
      if (material && material.length<=160) materials.add(material);
      const options=[entry.color].flat();
      if (!options.length) colors.add('');
      for (const option of options) {
        const value=typeof option==='string' ? option.trim() : '';
        colors.add(value.length<=160 ? value : '');
      }
    }
    for(const script of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {visit(JSON.parse(script.textContent));} catch { /* 다음 상품 정보 확인 */ }
    }
    const attributes={};
    if (materials.size===1) attributes.listedMaterial=[...materials][0];
    const [color]=colors;
    if (colors.size===1 && color) attributes.listedColor=color;
    return attributes;
  }
  window.addEventListener('pointermove', e => {
    const image = hit(e);
    frame.style.display = image ? 'block' : 'none';
    if (!image) return;
    const {left,top,width,height} = image.getBoundingClientRect();
    Object.assign(frame.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  },options);
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {stop();}
  },options);
  window.addEventListener('click', async e => {
    e.preventDefault();
    e.stopImmediatePropagation();
    const image = hit(e);
    if (!image) {hint.textContent='이 위치에서 이미지를 찾지 못했어요. 다른 사진을 고르거나 Esc를 누르세요.';return;}
    let src = image.currentSrc || image.src;
    let transparentBackground = false;
    // 같은 출처이거나 CORS를 허용한 이미지는 작은 사본을 저장한다.
    try {
      const scale = Math.min(1,900/Math.max(image.naturalWidth,image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1,Math.round(image.naturalWidth*scale));
      canvas.height = Math.max(1,Math.round(image.naturalHeight*scale));
      const context = canvas.getContext('2d');
      context.drawImage(image,0,0,canvas.width,canvas.height);
      const rgba = context.getImageData(0,0,canvas.width,canvas.height).data;
      let hasAlpha = false, clearPixels = 0;
      for (let i = 3; i < rgba.length; i += 4) {
        if (rgba[i] < 255) hasAlpha = true;
        if (rgba[i] === 0) clearPixels++;
      }
      const pixelCount = canvas.width * canvas.height;
      const corners = [0,canvas.width-1,pixelCount-canvas.width,pixelCount-1];
      transparentBackground = clearPixels >= pixelCount * 0.08 && clearPixels < pixelCount && corners.every(p=>rgba[p*4+3]===0);
      src = hasAlpha ? canvas.toDataURL('image/webp',0.9) : canvas.toDataURL('image/jpeg',0.8);
    } catch { /* 다른 출처의 상품 사진은 원본 이미지 주소로 표시한다. */ }
    if (!/^(https?:\/\/|data:image\/(?:jpeg|webp);base64,)/i.test(src)) {hint.textContent='이 이미지를 저장할 수 없어요. 다른 사진을 골라 주세요.';return;}
    const bounds=image.getBoundingClientRect();
    const crop={left:Math.max(0,bounds.left),top:Math.max(0,bounds.top),right:Math.min(innerWidth,bounds.right),bottom:Math.min(innerHeight,bounds.bottom),width:innerWidth,height:innerHeight};
    const item = {src, imageUrl:image.currentSrc || image.src, name:(image.alt.trim()||document.title||'선택한 옷').slice(0,100), url:location.href};
    if (transparentBackground && src.startsWith('data:image/webp;')) item.transparent = true;
    item.point=src.startsWith('data:') ? globalThis.closetImagePoint(image,e) :
      {x:(e.clientX-crop.left)/(crop.right-crop.left),y:(e.clientY-crop.top)/(crop.bottom-crop.top)};
    const attributes=listedAttributes(item.imageUrl);
    if(Object.keys(attributes).length) {
      item.attributes=attributes;
      item.attributeSources=Object.fromEntries(Object.keys(attributes).map(key=>[key,'seller']));
    }
    stop();
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    await chrome.runtime.sendMessage({type:'selection',item,crop});
  },options);
})();
