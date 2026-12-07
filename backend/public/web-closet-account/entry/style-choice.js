function showStyleChoices(items) {
  const main=document.getElementById('firstStyle');
  const extras=document.getElementById('extraStyles');
  const submit=document.getElementById('finish');
  main.replaceChildren(new Option('선택하세요','',true,true),
    ...items.map(style=>new Option(style.display_name,style.id)));
  extras.replaceChildren(...items.map(style=>{
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.value=style.id;
    label.append(input,style.display_name);
    return label;
  }));
  const choices=[...extras.querySelectorAll('input')];
  function update() {
    for (const input of choices) if (input.value===main.value) input.checked=false;
    const full=choices.filter(input=>input.checked).length>=2;
    for (const input of choices) {
      input.parentElement.hidden=input.value===main.value;
      input.disabled=input.value===main.value || (full && !input.checked);
    }
    submit.disabled=!main.value;
  }
  main.onchange=extras.onchange=update;
  update();
}

async function saveStyleChoices(api) {
  const main=document.getElementById('firstStyle').value;
  if (!main) throw Error('대표 스타일을 선택하세요.');
  const extra=[...document.querySelectorAll('#extraStyles input:checked')];
  const preferences=[{aesthetic_id:main,role:'main'},...extra.map(input=>({aesthetic_id:input.value,role:'sub'}))];
  await api('/me/aesthetics','PUT',{preferences});
  const saved=await api('/me/onboarding','PUT',{completed:true,tutorial_seen:false,knows_aesthetic:true});
  if (!saved.completed) throw Error('온보딩 저장을 확인하세요.');
}
