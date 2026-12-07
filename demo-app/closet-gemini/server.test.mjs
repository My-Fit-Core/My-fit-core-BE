import test from 'node:test';
import assert from 'node:assert/strict';
import {createClosetServer} from './server.mjs';

test('선택 사진 전송, 속성 검수, 단독컷 응답과 거절 처리', async t=>{
  const id='a'.repeat(32), origin='chrome-extension://'+id;
  const config={extensionId:id,key:'test',attributes:'vlm-test',portrait:'image-test'};
  const calls=[];
  let parts=[{text:JSON.stringify({category:'상의',materials:['울','미등록'],patterns:['무지'],seasons:['가을','겨울'],brand:'추측',fit:'미등록'})}];
  const server=createClosetServer(config,async(url,options)=>{
    calls.push({url,body:JSON.parse(options.body)});
    return Response.json({candidates:[{content:{parts}}]});
  },async authorization=>authorization==='Bearer test-user');
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const image='data:image/png;base64,AA==';
  const post=(path,source=origin,data=image,productName,point)=>fetch('http://127.0.0.1:'+server.address().port+'/'+path,{
    method:'POST',headers:{Origin:source,'Content-Type':'application/json',Authorization:'Bearer test-user'},body:JSON.stringify({image:data,productName,point})
  });
  assert.equal((await post('attributes','https://shop.example')).status,403);
  for(const path of ['attributes','portrait','outline']){
    for(const authorization of ['', 'Bearer expired']){
      const res=await fetch('http://127.0.0.1:'+server.address().port+'/'+path,{method:'POST',
        headers:{Origin:origin,'Content-Type':'application/json',Authorization:authorization},body:'{}'});
      assert.equal(res.status,401);
    }
  }
  assert.equal(calls.length,0);
  assert.equal((await post('attributes',origin,'https://shop.example/product')).status,400);
  const result=await (await post('attributes')).json();
  assert.deepEqual(result.attributes,{category:'상의',seasons:['가을','겨울'],materials:['울'],patterns:['무지']});
  assert.equal(calls.length,1);
  assert.equal(calls[0].body.generationConfig.responseMimeType,'application/json');
  assert.deepEqual(calls[0].body.contents[0].parts[1],{inlineData:{mimeType:'image/png',data:'AA=='}});
  assert.equal(calls[0].body.contents[0].parts.length,2);
  await post('attributes',origin,image,'베이지 슬랙스');
  assert.match(calls[1].body.contents[0].parts[2].text,/"productName":"베이지 슬랙스"/);
  assert.equal((await post('portrait')).status,422);
  parts=[{inlineData:{mimeType:'image/png',data:'AA=='}}];
  assert.equal((await (await post('portrait')).json()).image,image);
  const point={x:0.27,y:0.93};
  const outline={outer:[[[10,10],[700,500],[500,500]]],holes:[]};
  parts=[{text:JSON.stringify(outline)}];
  const before=calls.length;
  assert.equal((await post('outline')).status,400);
  assert.equal((await post('outline',origin,image,'셔츠',{x:1,y:0.5})).status,400);
  assert.equal(calls.length,before);
  assert.deepEqual(await (await post('outline',origin,image,'셔츠',point)).json(),outline);
  assert.match(calls.at(-1).url,/vlm-test/);
  assert.match(calls.at(-1).body.contents[0].parts.at(-1).text,/"point":\{"x":0\.27,"y":0\.93\}/);
  for(const invalid of [{outer:[],holes:[]},{outer:[[[0,0],[1001,0],[0,1]]],holes:[]}]){
    parts=[{text:JSON.stringify(invalid)}];
    assert.equal((await post('outline',origin,image,'셔츠',point)).status,422);
  }
  config.key='';
  assert.equal((await post('attributes')).status,503);
});
