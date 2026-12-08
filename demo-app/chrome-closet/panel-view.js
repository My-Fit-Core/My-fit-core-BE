// 웹 초안과 확장은 같은 패널을 사용한다.
document.querySelector('.closet').innerHTML = `
  <header class="mast"><strong>MAFICO</strong><span>웹 옷장</span><button hidden id="feedLink" type="button">피드 보기</button><a id="accountLink" href="http://localhost:3000/web-closet-account/" target="_blank" rel="noopener noreferrer">계정 옷장 열기</a></header>
  <nav class="dock" aria-label="웹 옷장 메뉴">
    <button data-view="pick" aria-pressed="true">수집</button>
    <button data-view="owned" aria-pressed="false">내 옷장</button>
    <button data-view="wish" aria-pressed="false">위시리스트</button>
  </nav>
  <div class="pages">
    <section id="pick">
      <section class="capture">
        <div id="emptyHint">
          <div class="finder" aria-hidden="true"><i class="glyph gallery"></i></div>
          <h1>옷 사진 수집</h1>
          <p>쇼핑몰에서 사진을 누르면 여기에 등록 후보가 나타납니다. 사진을 확인한 뒤 저장하세요.</p>
        </div>
        <h1 class="editing-title">옷 편집</h1>
        <button id="start" class="primary"><i class="glyph gallery"></i><span>상품 사진 고르기</span></button>
      </section>
      <label id="queue" hidden>등록 후보<select id="drafts"></select></label>
      <div id="preview" hidden>
        <section class="studio" aria-label="대표 사진">
          <img id="photo" class="photo" alt="선택한 대표 사진">
          <small id="sourceNote"></small>
          <div class="tools"><button id="extract">의상 추출</button><button id="revert" hidden>원본으로 복원</button></div>
          <section id="review" hidden>
            <h2>사진 비교</h2>
            <label>대상 의류<select id="pieces"></select></label>
            <small id="localFinding"></small>
            <div class="compare">
              <figure><img id="compareOriginal" alt="선택한 원본"><figcaption>원본 · 눌러서 대상 변경</figcaption></figure>
              <figure><img id="result" alt="추출한 의류"><figcaption>추출 결과</figcaption></figure>
            </div>
            <div class="tools"><button id="use" class="primary">이 의류 적용</button><button id="dismiss">취소</button></div>
          </section>
          <details id="outlineTools" hidden>
            <summary>겹친 옷 다시 찾기</summary>
            <label><input type="checkbox" id="outlineConsent">수집한 원본 사진·클릭 위치·옷 이름을 Google Gemini에 전송하는 데 동의</label>
            <button id="findOutline" disabled>누른 옷의 윤곽 찾기</button>
          </details>
          <details id="teamTools" hidden>
            <summary>팀 모델로 누끼 비교</summary>
            <p>상품 원본과 클릭 위치를 이 PC의 팀 모델 시험 서버로 보냅니다.</p>
            <button id="teamExtract">팀 모델로 추출</button>
          </details>
          <section id="aiStudio" class="ai-studio" hidden>
            <h2>선택한 한 벌</h2>
            <p id="aiNotice">선택한 옷 사진과 입력한 옷 이름을 Google Gemini로 보냅니다. 이름이 상품과 맞는지 확인하세요.</p>
            <label id="consentRow"><input type="checkbox" id="aiConsent">사진과 옷 이름 전송에 동의</label>
            <div class="tools"><button id="analyze">속성 제안받기</button><button id="portrait">단독컷 만들기</button></div>
            <section id="generated" hidden><div class="compare">
              <figure><img id="aiBefore" alt="선택한 옷"><figcaption>선택한 옷</figcaption></figure>
              <figure><img id="aiAfter" alt="단독컷 결과"><figcaption>단독컷</figcaption></figure>
            </div>
            <details id="portraitOriginal" hidden>
              <summary>원본에서 옷의 세부 특징 확인</summary>
              <img id="portraitSource" class="photo" alt="수집한 상품 원본">
              <small>목둘레, 소맷단, 밑단을 단독컷과 비교하세요.</small>
            </details>
            <div class="tools"><button id="applyPortrait" class="primary">대표 사진으로 적용</button><button id="cancelPortrait">취소</button></div></section>
          </section>
        </section>
        <section class="inspector"><h2>옷 정보</h2>
          <label>이름<input id="name" maxlength="100"></label>
          <label>대분류<input id="category" maxlength="40" list="categories"><datalist id="categories"><option>상의</option><option>하의</option><option>아우터</option><option>가방</option><option>신발</option><option>액세서리</option></datalist></label>
          <label>대표 색<input id="color" type="color" value="#808080"></label>
          <label>저장 위치<select id="destination"><option value="owned" selected>내 옷장</option><option value="wish">위시리스트</option></select></label>
          <div id="garmentDetails" class="garment-details"></div>
          <datalist id="closetNames"></datalist>
        </section>
      </div>
    </section>
    <section id="collection" hidden><h1 id="heading"></h1><div id="remoteRows" hidden></div><button id="nextRows" hidden>더 보기</button><h2 id="localHeading" hidden>이 기기에 보관한 사진</h2><div id="items"></div></section>
  </div>
  <p role="status" id="status"></p>
  <footer class="save-bar"><button id="discard">후보 삭제</button><button class="primary" id="save">저장</button></footer>`;
