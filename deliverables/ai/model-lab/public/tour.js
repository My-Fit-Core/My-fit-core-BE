const get = id => document.getElementById(id);
const steps = [
  ["#worker","4060 연결 확인","초록색은 최근 3분 안에 PC가 응답했다는 뜻입니다. 회색이면 옆의 글자로 연결 대기, 오프라인, 상태 확인 대기를 구분하세요."],
  ["#profile-list","모델 고르기","A와 B는 단독 모델입니다. A+B는 두 모델이 역할을 나눕니다. 확인할 구성을 모두 선택하세요."],
  [".drop","사진 추가","파일을 끌어다 놓거나 클릭해서 사진을 담으세요. 옷 라벨에서 소재를 확인했다면 사진마다 정답을 선택하세요."],
  ["#run","분석 실행","분석 실행을 누르면 선택한 모델에 같은 사진을 보냅니다. 병렬 실행을 켜면 최대 두 작업이 GPU를 함께 사용합니다."],
  ["#results","분석 결과 확인","분석이 끝나면 원본과 배경을 제거한 의상 사진이 나타납니다. 다른 결과를 보려면 사진과 모델을 선택하세요. 아래 측정 결과에서 모델 로딩 시간과 사진 분석 시간을 비교하세요."]
];
const guide=get("guide"), shade=get("shade");
let index=0, previous;
function position() {
  if (guide.hidden) return;
  const r=document.querySelector(steps[index][0]).getBoundingClientRect();
  Object.assign(shade.style,{left:r.left-3+"px",top:r.top-3+"px",width:r.width+6+"px",height:r.height+6+"px"});
  const h=guide.offsetHeight;
  const below=r.bottom+10, above=r.top-h-10;
  guide.style.top=Math.max(5, Math.min(innerHeight-h-5, below+h<=innerHeight || above<0 ? below : above))+"px";
  guide.style.left=Math.max(5,Math.min(innerWidth-guide.offsetWidth-5,r.left))+"px";
}
function show(n) {
  index=n;
  const [selector,title,copy]=steps[n];
  guide.hidden=shade.hidden=false;
  document.querySelector("main").inert=true;
  document.querySelector("header").inert=true;
  document.querySelector(selector).scrollIntoView({block:"center",behavior:"instant"});
  get("guide-step").textContent=(n+1)+" / "+steps.length;
  get("guide-title").textContent=title;
  get("guide-text").textContent=copy;
  get("back").disabled=n===0;
  get("next").textContent=n===steps.length-1 ? "시작하기" : "다음";
  position(); get("next").focus({preventScroll:true});
}
function close() {
  guide.hidden=shade.hidden=true;
  document.querySelector("main").inert=document.querySelector("header").inert=false;
  localStorage.setItem("lab.tour.1","done");
  (previous || get("show-tour")).focus({preventScroll:true});
  if (!previous) window.scrollTo(0,0);
}
get("show-tour").onclick=()=>{previous=get("show-tour");show(0);};
get("back").onclick=()=>show(index-1);
get("next").onclick=()=>index===steps.length-1 ? close() : show(index+1);
get("skip").onclick=close;
guide.onkeydown=e=>{
  if(e.key==="Escape"){e.preventDefault();close();}
  if(e.key==="Tab"){
    const buttons=[...guide.querySelectorAll("button:not(:disabled)")];
    const end=e.shiftKey ? buttons[0] : buttons.at(-1);
    if(document.activeElement===end){e.preventDefault();(e.shiftKey ? buttons.at(-1) : buttons[0]).focus();}
  }
};
window.addEventListener("scroll",position,{passive:true});
window.addEventListener("resize",position);
if(new URLSearchParams(location.search).has("setup")){
  get("install").open=true; get("install").scrollIntoView();
}else if(!localStorage.getItem("lab.tour.1")) show(0);
