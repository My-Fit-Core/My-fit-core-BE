import * as ort from './vendor/ort.wasm.min.mjs';
import {studioMask} from './studio-mask.mjs';

const revision = 'cb6ac44e641faa309f29561c1afe08d87ef52631';
const modelUrl = 'https://huggingface.co/Xenova/segformer_b2_clothes/resolve/' + revision + '/onnx/model_quantized.onnx';
const digest = '2b18fbdd196a7ee12702c2fceaa6f812fe70d1154573a43bd62667b9157ee48d';
const labels = {1:'모자',3:'선글라스',4:'상의',5:'치마',6:'바지',7:'원피스',8:'벨트',9:'신발',16:'가방',17:'스카프'};
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = new URL('./vendor/',import.meta.url).href;
let session;

async function loadModel() {
  const cache = await caches.open('clothes-' + revision);
  const cached = await cache.match(modelUrl);
  const response = cached || await fetch(modelUrl,{credentials:'omit',signal:AbortSignal.timeout(120000)});
  if (!response.ok) throw Error('모델을 받지 못했습니다. 인터넷 연결을 확인하세요.');
  const bytes = await response.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
  if (Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('') !== digest) {
    await cache.delete(modelUrl);
    throw Error('모델 파일을 확인하지 못했습니다. 다시 시도하세요.');
  }
  if (!cached) await cache.put(modelUrl,new Response(bytes));
  return ort.InferenceSession.create(bytes,{executionProviders:['wasm']});
}
function canvas(width,height) {
  const surface = new OffscreenCanvas(width,height);
  return surface.getContext('2d',{willReadFrequently:true});
}
function modelInput(bitmap) {
  const size = 512, area = size*size, ctx = canvas(size,size);
  ctx.fillStyle='white';
  ctx.fillRect(0,0,size,size);
  ctx.drawImage(bitmap,0,0,size,size);
  const rgba = ctx.getImageData(0,0,size,size).data;
  const values = new Float32Array(area*3);
  for (let c=0;c<3;c++) {
    const mean=[0.485,0.456,0.406][c],std=[0.229,0.224,0.225][c];
    for(let i=0;i<area;i++) values[c*area+i]=(rgba[4*i+c]/255-mean)/std;
  }
  return new ort.Tensor('float32',values,[1,3,size,size]);
}
function componentAt(ids,width,height,start) {
  const region = new Uint8Array(ids.length);
  const queue = [start], label = ids[start];
  region[start] = 1;
  function visit(next) {
    if (region[next] || ids[next] !== label) return;
    region[next] = 1;
    queue.push(next);
  }
  for (let i = 0; i < queue.length; i++) {
    const pos = queue[i], x = pos % width, y = Math.floor(pos / width);
    if (x > 0) visit(pos - 1);
    if (x + 1 < width) visit(pos + 1);
    if (y > 0) visit(pos - width);
    if (y + 1 < height) visit(pos + width);
  }
  return {region,size:queue.length};
}
async function extract(bitmap,logits,point) {
  const [,classes,height,width]=logits.dims;
  const area=width*height, ids=new Uint8Array(area), counts={};
  for(let i=0;i<area;i++) {
    let best=0;
    for(let c=1;c<classes;c++) if(logits.data[c*area+i]>logits.data[best*area+i]) best=c;
    ids[i]=best===10?9:best;
    counts[ids[i]]=(counts[ids[i]]||0)+1;
  }
  const results=[];
  const parts=Object.keys(labels).map(Number).filter(id=>counts[id]>=area*0.003).sort((a,b)=>counts[b]-counts[a]);
  const validPoint=point && point.x>=0 && point.x<1 && point.y>=0 && point.y<1;
  const start=validPoint ? Math.floor(point.y*height)*width+Math.floor(point.x*width) : -1;
  const clicked=ids[start];
  const pointMatched=parts.includes(clicked);
  if(pointMatched) parts.unshift(...parts.splice(parts.indexOf(clicked),1));
  const groups=parts.map(id=>({group:[id],label:labels[id],width,height}));
  if(parts.includes(4)&&parts.includes(7)) groups.push({group:[4,7],label:'상의 + 원피스 영역 합치기',width,height});
  if(pointMatched) {
    const {region,size}=componentAt(ids,width,height,start);
    if(size>=area*0.003 && counts[clicked]-size>=area*0.003) {
      groups.unshift({group:[clicked],label:labels[clicked]+' · 선택한 영역',width,height,region});
    }
  }
  const skinArea=[2,11,12,13,14,15].reduce((sum,id)=>sum+(counts[id]||0),0);
  const target=parts[0];
  if ([4,5,6,7].includes(target) && skinArea < area * 0.015) {
    const scale=Math.min(1,512/Math.max(bitmap.width,bitmap.height));
    const sw=Math.max(1,Math.round(bitmap.width*scale)),sh=Math.max(1,Math.round(bitmap.height*scale));
    const sample=canvas(sw,sh);
    sample.fillStyle='white';
    sample.fillRect(0,0,sw,sh);
    sample.drawImage(bitmap,0,0,sw,sh);
    const region=studioMask(sample.getImageData(0,0,sw,sh).data,sw,sh,ids,width,height,target,validPoint ? point : null);
    if(region) groups.push({group:[target],label:'단색 배경에서 추출',width:sw,height:sh,region});
  }
  for(const {group,label,width:mw,height:mh,region} of groups) {
    const mask=canvas(mw,mh), pixels=mask.createImageData(mw,mh);
    let left=mw,right=0,top=mh,bottom=0;
    for(let i=0;i<mw*mh;i++) if(region ? region[i] : group.includes(ids[i])) {
      pixels.data[i*4+3]=255;
      const x=i%mw,y=Math.floor(i/mw);
      left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
    }
    mask.putImageData(pixels,0,0);
    const cut=canvas(bitmap.width,bitmap.height);
    cut.drawImage(bitmap,0,0);cut.globalCompositeOperation='destination-in';
    cut.drawImage(mask.canvas,0,0,bitmap.width,bitmap.height);
    const sx=bitmap.width/mw,sy=bitmap.height/mh;
    const w=Math.ceil((right-left+1)*sx),h=Math.ceil((bottom-top+1)*sy);
    const size=Math.min(640,Math.max(w,h)+24),thumb=canvas(size,size);
    const ratio=(size-20)/Math.max(w,h);
    thumb.drawImage(cut.canvas,left*sx,top*sy,w,h,(size-w*ratio)/2,(size-h*ratio)/2,w*ratio,h*ratio);
    const rgba=thumb.getImageData(0,0,size,size).data,bins=new Map();
    for(let i=0;i<rgba.length;i+=32) if(rgba[i+3]>200) {
      const bin=(rgba[i]>>5)*64+(rgba[i+1]>>5)*8+(rgba[i+2]>>5);
      bins.set(bin,(bins.get(bin)||0)+1);
    }
    const color=[...bins.entries()].sort((a,b)=>b[1]-a[1])[0]?.[0]||0;
    const hex=[color>>6,(color>>3)&7,color&7].map(v=>(v*32+16).toString(16).padStart(2,'0')).join('');
    const blob=await thumb.canvas.convertToBlob({type:'image/webp',quality:.9});
    const combined=group.length>1;
    const name=labels[group[0]];
    results.push({label,category:combined?'':name,color:'#'+hex,src:new FileReaderSync().readAsDataURL(blob)});
  }
  return {choices:results,pointMatched:validPoint ? pointMatched : null};
}
self.onmessage=async ({data})=>{
  let bitmap,input,output;
  try {
    session ||= await loadModel();
    bitmap=await createImageBitmap(await (await fetch(data.src)).blob());
    input=modelInput(bitmap);
    output=await session.run({[session.inputNames[0]]:input});
    const result=await extract(bitmap,output[session.outputNames[0]],data.point);
    self.postMessage({id:data.id,...result});
  } catch(error){self.postMessage({id:data.id,error:error.message});}
  finally{bitmap?.close();input?.dispose();Object.values(output||{}).forEach(t=>t.dispose());}
};
