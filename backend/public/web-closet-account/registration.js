const el = id => document.getElementById(id);

// 로그인한 사용자와 이 탭에서만 진행 중인 등록을 복구한다.
export function openRegistration({owner,profile,api,action,photo,storageUrl,categories,refresh}) {
  const key = 'mafico-registration-' + owner;
  let task = JSON.parse(sessionStorage.getItem(key) || 'null');
  let rows = [];
  const record = () => sessionStorage.setItem(key,JSON.stringify(task));
  const note = text => { el('registrationStatus').textContent = text; };
  const batchPath = () => '/garment-batches/' + task.batch;
  let previewUrl;
  function showInput() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const file=el('file').files[0];
    el('inputPhoto').hidden=!file;
    if (file) {
      previewUrl=URL.createObjectURL(file);
      el('inputPhoto').src=previewUrl;
    } else el('inputPhoto').removeAttribute('src');
  }
  el('file').onchange=showInput;

  async function check() {
    if (task.confirm) return confirm();
    const job = await api('/analysis-jobs/' + task.job);
    if (job.status === 'queued' || job.status === 'running') {
      note(job.status === 'queued' ? '분석을 기다리고 있습니다. 잠시 후 결과를 확인하세요.' : '분석 중 · '+job.progress+'%'); return;
    }
    if (job.status === 'failed' || job.status === 'cancelled') {
      note('분석을 마치지 못했습니다. 다른 사진을 선택하거나 같은 사진을 다시 분석하세요.');
      sessionStorage.removeItem(key); task=null; el('upload').hidden=false; el('checkJob').hidden=true; return;
    }
    const page = await api(batchPath()+'/drafts');
    rows = page.items.filter(item=>['edited','predicted'].includes(item.status));
    el('candidates').replaceChildren();
    if (!rows.length) {
      note('등록할 옷이 없습니다. 다른 사진을 선택하세요.');
      sessionStorage.removeItem(key); task=null; el('upload').hidden=false; el('checkJob').hidden=true; return;
    }
    for (const row of rows) {
      const group = document.createElement('div');
      const label = document.createElement('label');
      const checkbox = document.createElement('input');
      checkbox.type='checkbox'; checkbox.checked=true;
      label.append(checkbox, row.current_attributes.subcategory || '검출된 옷');
      if (row.image?.url) group.append(photo(row.image.url,'검출된 옷'));
      const select = document.createElement('select');
      select.setAttribute('aria-label','의류 분류');
      select.add(new Option('분류 선택',''));
      for (const [id,name] of Object.entries(categories)) select.add(new Option(name,id));
      select.value=row.current_attributes.category || '';
      group.append(label,select); el('candidates').append(group);
      row.checkbox=checkbox; row.select=select;
    }
    el('checkJob').hidden=true; el('confirmItems').hidden=false;
    note(job.status==='partial_failed'?'일부 옷만 찾았습니다. 등록할 옷을 선택하세요.':'등록할 옷과 분류를 확인하세요.');
  }
  async function upload() {
    const file = el('file').files[0];
    if (!el('consent').checked) throw Error('사진 분석에 동의한 뒤 시작하세요.');
    if (!file || !['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size>20971520) {
      throw Error('20MB 이하의 JPG, PNG 또는 WebP 사진을 선택하세요.');
    }
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer())),n=>n.toString(16).padStart(2,'0')).join('');
    if (!task || task.hash!==hash) {task={hash,key:crypto.randomUUID()}; record();}
    if (!profile.ai_notice_accepted_at) {
      const saved=await api('/me','PATCH',{ai_notice_accepted:true});
      profile.ai_notice_accepted_at=saved.ai_notice_accepted_at;
    }
    const slot=await api('/garment-batches','POST',{content_type:file.type,file_size:file.size},task.key+'-batch');
    task.batch=slot.batch.id; record();
    if (slot.batch.status==='awaiting_upload') {
      const sent=await fetch(storageUrl(slot.upload.url),{method:'PUT',headers:slot.upload.headers,body:file});
      if (!sent.ok && ![400,409].includes(sent.status)) throw Error('사진을 전송하지 못했습니다. 다시 시도하세요.');
      await api(batchPath()+'/complete-upload','POST',undefined,task.key+'-upload');
    }
    const job=await api(batchPath()+'/analysis-jobs','POST',undefined,task.key+'-job');
    sessionStorage.removeItem('mafico-selected-photo');
    task.job=job.id; record(); el('upload').hidden=true; el('checkJob').hidden=false;
    await check();
  }
  async function confirm() {
    if (!task.confirm) {
      const chosen=rows.filter(row=>row.checkbox.checked);
      if (!chosen.length || chosen.some(row=>!row.select.value)) throw Error('등록할 옷을 선택하고 분류를 지정하세요.');
      for (const row of chosen) {
        if (row.select.value!==row.current_attributes.category) {
          const saved=await api('/garment-drafts/'+row.id,'PATCH',{expected_version:row.version,attributes:{category:row.select.value}});
          Object.assign(row,saved);
        }
      }
      task.confirm={draft_ids:chosen.map(row=>row.id),draft_versions:Object.fromEntries(chosen.map(row=>[row.id,row.version]))};
      record();
    }
    try { await api(batchPath()+'/confirm','POST',task.confirm,task.key+'-confirm'); }
    catch(error) {
      if (error.code==='VERSION_CONFLICT' || error.code==='DRAFT_VERSION_CONFLICT') {
        delete task.confirm; record(); await check();
      }
      throw error;
    }
    const count=task.confirm.draft_ids.length;
    sessionStorage.removeItem(key); task=null; rows=[];
    el('candidates').replaceChildren(); el('confirmItems').hidden=el('checkJob').hidden=true;
    el('upload').hidden=false; el('file').value=''; el('consent').checked=false;
    showInput();
    note('이 계정의 옷장에 '+count+'벌을 등록했습니다.'); await refresh();
  }

  action('upload',upload); action('checkJob',check); action('confirmItems',confirm);
  if (task) {
    el('register').open=true;
    el('checkJob').hidden=!task.job; el('upload').hidden=!!task.job;
    note(task.job?'진행 중인 등록이 있습니다. 결과를 확인하세요.':'등록을 계속하려면 같은 사진을 다시 선택하세요.');
  }
  async function receivePhoto() {
    const transfer=JSON.parse(sessionStorage.getItem('mafico-selected-photo') || 'null');
    if (!transfer || task?.job) return;
    el('register').open=true;
    const response=await chrome.runtime.sendMessage(transfer.extension,{type:'read-selected-photo',nonce:transfer.nonce});
    if (!/^data:image\/(png|jpeg|webp);base64,/i.test(response?.image)) throw Error();
    const blob=await (await fetch(response.image)).blob();
    const files=new DataTransfer();
    files.items.add(new File([blob],'선택한-대표사진.'+blob.type.split('/')[1],{type:blob.type}));
    el('file').files=files.files;
    showInput();
    note('확장에서 고른 대표 사진입니다. 이 계정에 올리려면 사진 분석을 시작하세요.');
  }
  receivePhoto().catch(()=>note('확장에서 사진을 다시 보내거나 내려받은 사진을 선택하세요.'));
}
