function renderGarmentEditor(host, item, commit) {
  host.replaceChildren();
  const values = {...item.attributes};
  const sources = {...item.attributeSources};
  const groups = [
    ['분류와 착용', ['subtype','garmentType','seasons','occasions','rating','closetName']],
    ['색상과 원단', ['colorName','listedColor','listedMaterial','materials','patterns']],
    ['형태와 디자인', ['styles','necklines','fit','sleeve','length','features']],
    ['상품과 구매', ['brand','size','price','currency','purchaseDate','purchaseUrl','productCode','note']]
  ];
  for (const [title, keys] of groups) {
    const heading = document.createElement('h3');
    heading.textContent = title;
    host.append(heading);
    for (const key of keys) {
      const field = garmentFields[key];
      if (field.readOnly && !values[key]) continue;
      const row = document.createElement('details');
      const summary = document.createElement('summary');
      const value = document.createElement('span');
      const body = document.createElement('div');
      body.className = 'attribute-options';
      summary.append(field.label, value);
      row.append(summary, body);
      host.append(row);
      function display() {
        const raw = values[key];
        const label = Array.isArray(raw) ? raw.join(', ') : raw;
        const sourceLabel={gemini:' · AI 추정',seller:' · 판매자 표기'}[sources[key]] || '';
        value.textContent = (label || '미입력') + (label ? sourceLabel : '');
        for (const button of body.querySelectorAll('button')) {
          const selected = Array.isArray(raw) ? raw.includes(button.value) : raw === button.value;
          button.setAttribute('aria-pressed', String(selected));
        }
      }
      function change(next) {
        values[key] = next;
        sources[key] = 'user';
        commit({attributes:{...values}, attributeSources:{...sources}}, key);
        display();
      }
      if (field.options) {
        for (const option of field.options) {
          const button = document.createElement('button');
          button.type = 'button';
          button.value = option;
          button.textContent = key === 'rating' ? option + '점' : option;
          if (key === 'colorName') {
            const dot = document.createElement('i');
            dot.style.background = garmentPalette[option] || 'linear-gradient(45deg,#f89,#fd9,#68a)';
            button.prepend(dot);
          }
          button.onclick = () => {
            if (!field.multi) return change(values[key] === option ? '' : option);
            const list = Array.isArray(values[key]) ? values[key] : [];
            change(list.includes(option) ? list.filter(x => x !== option) : [...list,option]);
          };
          body.append(button);
        }
      } else {
        const input = document.createElement('input');
        input.type = field.type;
        input.readOnly = Boolean(field.readOnly);
        input.setAttribute('aria-label', field.label);
        if(key==='closetName'){
          input.setAttribute('list','closetNames');
          input.placeholder='기존 옷장 선택 또는 이름 입력';
        }
        input.maxLength = key === 'purchaseUrl' ? 2048 : 160;
        if (field.type === 'number') { input.min='0'; input.step='any'; }
        if (field.type === 'url') input.pattern='https?://.+';
        input.value = values[key] || '';
        input.onchange = () => {
          if (input.reportValidity()) change(input.value.trim());
          else input.value = values[key] || '';
        };
        body.append(input);
      }
      display();
    }
  }
}
