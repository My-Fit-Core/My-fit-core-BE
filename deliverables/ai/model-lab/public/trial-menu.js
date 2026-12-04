const routes = [
  ["model", "모델 테스트", "/?view=model"],
  ["closet", "웹 옷장 시험", "/web-closet/index.html"],
  ["closet-next", "옷 등록 초안", "/web-closet/closet-next/index.html"],
  ["preview", "초기 화면 시안", "/preview/index.html"],
];

class TrialMenu extends HTMLElement {
  connectedCallback() {
    if (this.shadowRoot) return;
    const root = this.attachShadow({mode:"open"});
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = new URL("./trial-menu.css", import.meta.url);
    const menu = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "다른 시험";
    const nav = document.createElement("nav");
    nav.setAttribute("aria-label", "시험 화면");
    for (const [id, label, path] of routes) {
      if (id === this.getAttribute("current")) continue;
      const link = document.createElement("a");
      link.textContent = label;
      link.href = new URL(path, "https://mafico-demo.vercel.app");
      link.target = "_top";
      nav.append(link);
    }
    menu.append(summary, nav);
    root.append(css, menu);
    menu.onkeydown = event => {
      if (event.key === "Escape") { menu.open = false; summary.focus(); }
    };
    menu.onfocusout = event => { if (!menu.contains(event.relatedTarget)) menu.open = false; };
  }
}
customElements.define("mafico-trial-menu", TrialMenu);

const mount = document.querySelector("script[data-trial-host]");
if (mount) {
  const menu = document.createElement("mafico-trial-menu");
  menu.setAttribute("current", mount.dataset.current);
  document.querySelector(mount.dataset.trialHost)?.append(menu);
}
