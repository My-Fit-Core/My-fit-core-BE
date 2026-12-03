// 웹 초안과 Chrome 패널은 같은 화면을 사용한다. 각 진입점이 동작을 연결한다.
document.querySelector('.closet').innerHTML = `
  <header class="mast"><strong>MAFICO</strong><span>웹 옷장</span></header>
  <div class="pages">
    <section id="pick">
      <section class="capture">
        <div id="emptyHint" class="swatch-board" aria-hidden="true">
          <i class="fabric check"></i><i class="fabric stripe"></i><i class="fabric green"><b>M</b></i>
        </div>
        <h1>옷 수집</h1>
        <p>쇼핑 페이지에서 보관할 옷 사진을 고르세요.</p>
        <button id="start" class="primary"><i class="glyph gallery"></i><span>상품 사진 고르기</span></button>
      </section>
      <label id="queue" hidden>등록 후보<select id="drafts"></select></label>
      <div id="preview" hidden>
        <section class="paper">
          <h2>대표 사진</h2>
          <img id="photo" class="photo" alt="선택한 대표 사진">
          <small id="sourceNote"></small>
          <div class="commands"><button id="extract">의상 추출</button><button id="revert" hidden>원본으로 복원</button></div>
          <section id="review" hidden>
            <h3>사진 비교</h3>
            <label>대상 의류<select id="pieces"></select></label>
            <div class="compare">
              <figure><img id="compareOriginal" alt="선택한 원본"><figcaption>원본</figcaption></figure>
              <figure><img id="result" alt="추출한 의류"><figcaption>추출 결과</figcaption></figure>
            </div>
            <div class="commands"><button id="use" class="primary">이 의류 적용</button><button id="dismiss">취소</button></div>
          </section>
        </section>
        <section class="paper"><h2>옷 정보</h2>
          <label>옷 이름<input id="name" maxlength="100"></label>
          <div class="field-pair"><label>분류<input id="category" maxlength="40"></label><label>대표 색<input id="color" type="color" value="#808080"></label></div>
          <label>저장 위치<select id="destination"><option value="owned">옷장</option><option value="wish" selected>위시리스트</option></select></label>
          <div class="commands"><button class="primary" id="save">담기</button><button id="discard">후보 삭제</button></div>
        </section>
      </div>
    </section>
    <section id="collection" hidden><h1 id="heading"></h1><div id="items"></div></section>
  </div>
  <p role="status" id="status"></p>
  <nav class="dock" aria-label="웹 옷장 메뉴">
    <button data-view="pick" aria-pressed="true"><i class="glyph gallery"></i>수집</button>
    <button data-view="owned" aria-pressed="false"><i class="glyph wardrobe"></i>옷장</button>
    <button data-view="wish" aria-pressed="false"><i class="glyph pin"></i>위시리스트</button>
  </nav>`;
