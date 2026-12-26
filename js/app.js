/* =========================================================
   가늠 프로토타입 동작
   - 화면 이동, 3분 타이머, 우선순위 변경, 팝업, 시야 공유 장면
   ========================================================= */
(function () {
  "use strict";

  const device = document.getElementById("device");
  const screens = Array.from(device.querySelectorAll(".screen"));
  const flowList = document.getElementById("flow-list");

  // ---------- 1. 반복 부품 끼워 넣기 (상태 표시줄 · 탭바 · 툴바) ----------
  document.querySelectorAll("[data-include]").forEach((slot) => {
    const tpl = document.getElementById("tpl-" + slot.dataset.include);
    if (!tpl) return;
    slot.replaceWith(tpl.content.cloneNode(true));
  });

  // ---------- 2. 화면 크기에 맞춰 기기 크기 조절 ----------
  const shotMode = new URLSearchParams(location.search).has("shot");
  if (shotMode) document.body.classList.add("shot");

  // 비교용: ?shot&ref=그림주소&blend=diff → 피그마 그림을 기기 위에 겹쳐 봐요 (같은 곳은 검게 보여요)
  const params = new URLSearchParams(location.search);
  if (shotMode && params.get("ref")) {
    const ref = document.createElement("img");
    ref.src = params.get("ref");
    ref.style.cssText = `position:absolute;left:0;top:0;width:402px;height:auto;z-index:999;pointer-events:none;${
      params.get("blend") === "diff" ? "mix-blend-mode:difference" : "opacity:" + (params.get("o") || 0.5)
    }`;
    device.appendChild(ref);
  }

  function fit() {
    if (shotMode) return;
    const stage = device.parentElement;
    const landscape = device.classList.contains("is-landscape");
    const w = landscape ? 874 : 402;
    const h = landscape ? 402 : 874;
    const phone = phoneView.matches;
    let scale;
    if (phone && !landscape) {
      // 휴대폰 세로 화면: 가로를 꽉 채우고, 높이가 모자라면 위아래로 밀어서 봐요
      scale = stage.clientWidth / w;
      device.style.setProperty("--top", Math.max(0, (stage.clientHeight - h * scale) / 2) + "px");
      // 온보딩 버튼 위치용: 보이는 높이 (그림과 겹치지 않게 660보다 작아지지는 않아요)
      device.style.setProperty("--vis-h", Math.min(h, Math.max(660, stage.clientHeight / scale)) + "px");
    } else {
      device.style.removeProperty("--vis-h");
      const pad = phone ? 0 : 64;
      scale = Math.min(phone ? 1.5 : 1, (stage.clientWidth - pad) / w, (stage.clientHeight - pad) / h);
    }
    document.body.classList.toggle("is-phone-portrait", phone && !landscape);
    device.style.setProperty("--fit", scale.toFixed(4));
  }
  window.addEventListener("resize", fit);

  // 휴대폰 화면: 오른쪽 위 ☰ 버튼으로 화면 목록 열고 닫기
  const phoneView = window.matchMedia("(max-width: 700px), (max-height: 500px)");
  const navToggle = document.querySelector(".nav-toggle");
  if (navToggle) {
    navToggle.addEventListener("click", () => document.body.classList.toggle("nav-open"));
    document.querySelector(".proto-nav").addEventListener("click", (e) => {
      if (e.target.closest("button")) document.body.classList.remove("nav-open");
    });
  }

  // ---------- 3. 화면 이동 ----------
  let current = null;

  function go(id) {
    const next = screens.find((s) => s.dataset.screen === id);
    if (!next || next === current) return;
    const prevId = current && current.dataset.screen;

    if (current) {
      current.classList.remove("is-active");
      current.querySelectorAll(".dialog-layer[id]").forEach((d) => (d.hidden = true));
    }
    current = next;
    next.classList.add("is-active");
    device.classList.toggle("is-landscape", next.classList.contains("screen--landscape"));
    fit();
    device.parentElement.scrollTop = 0; // 새 화면은 맨 위부터

    if (id === "home") resetTimer();
    if (id.startsWith("view")) pauseTimer(); // 시야 공유를 시작하면 요청을 맡은 것이라 타이머를 멈춰요
    startBusCountdown(next);
    if (id === "view1") scheduleAutoNext(next, 2600);
    if (id === "splash" && !shotMode) scheduleAutoNext(next, 1800);
    if (id === "priority" && prevId === "home") {
      state.draft = state.priority; // 홈에서 새로 들어오면 저장된 기준부터 보여줘요
      renderPriority();
    }
    if (id === "region-sheet") {
      sheetPick = (AREAS.find((a) => !state.areas.includes(a.name)) || AREAS[0]).name;
      next.querySelector("input").value = "";
      renderAreaList();
    }
    setMeter(id === "envcheck" && !shotMode);
    if ("speechSynthesis" in window) speechSynthesis.cancel();

    flowList.querySelectorAll("button").forEach((b) => b.classList.toggle("is-current", b.dataset.go === id));
    history.replaceState(null, "", "#" + id);
  }

  // 왼쪽 화면 목록 만들기
  screens.forEach((s) => {
    if (s.dataset.group) {
      const h = document.createElement("li");
      h.className = "proto-nav__group";
      h.textContent = s.dataset.group;
      flowList.appendChild(h);
    }
    const li = document.createElement("li");
    li.innerHTML = `<button data-go="${s.dataset.screen}">${s.dataset.title}</button>`;
    flowList.appendChild(li);
  });

  // ---------- 4. 3분 타이머 ----------
  const LIMIT = 180; // 초
  let remaining = LIMIT;
  let timerId = null;

  const fmt = (sec) => `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;

  function renderTimer() {
    const [mm, ss] = fmt(remaining).split(":");
    device.querySelectorAll('[data-timer="big"]').forEach((el) => (el.innerHTML = `${mm}<span class="colon">:</span>${ss}`));
    device.querySelectorAll('[data-timer="small"]').forEach((el) => {
      el.textContent = `${mm}:${ss}`;
      el.classList.toggle("is-urgent", timerId !== null && remaining <= 30);
    });
    device.querySelectorAll("[data-progress]").forEach((el) => el.style.setProperty("--progress", (remaining / LIMIT).toFixed(4)));

    const running = timerId !== null;
    const hint = device.querySelector('[data-timer="hint"]');
    const startBtn = device.querySelector('[data-timer="start-btn"]');
    if (hint) hint.textContent = running ? "요청을 확인하는 중이에요" : "버튼을 누르면 시작돼요";
    if (startBtn) startBtn.textContent = running ? "요청 내용 보기" : "3분 시작하기";
  }

  function startTimer() {
    if (timerId !== null) return;
    timerId = setInterval(() => {
      remaining = Math.max(0, remaining - 1);
      renderTimer();
      if (remaining === 0) {
        clearInterval(timerId);
        timerId = null;
        go("detail");
        document.getElementById("time-over").hidden = false;
      }
    }, 1000);
    renderTimer();
  }

  function pauseTimer() {
    if (timerId !== null) clearInterval(timerId);
    timerId = null;
    renderTimer();
  }

  function resetTimer() {
    if (timerId !== null) clearInterval(timerId);
    timerId = null;
    remaining = LIMIT;
    renderTimer();
  }

  // ---------- 5. 시야 공유: 버스 도착까지 남은 시간 ----------
  let busId = null;
  function startBusCountdown(screen) {
    if (busId) clearInterval(busId);
    busId = null;
    const el = screen.querySelector("[data-countdown]");
    if (!el) return;
    let [m, s] = el.dataset.countdown.split(":").map(Number);
    let left = m * 60 + s;
    el.textContent = fmt(left);
    busId = setInterval(() => {
      left = Math.max(0, left - 1);
      el.textContent = fmt(left);
    }, 1000);
  }

  // 시야 연결 안내는 잠시 보여준 뒤 다음 장면으로
  let autoId = null;
  function scheduleAutoNext(screen, ms) {
    clearTimeout(autoId);
    autoId = setTimeout(() => {
      if (current === screen) go(screen.dataset.next);
    }, ms);
  }

  // ---------- 6. 설정 화면들 (도움 우선순위 · 지역 · 노선 · 가이드 · 1365 · 환경 점검) ----------
  // 화면 그림의 '00동'·'000번' 자리에 넣은 예시 데이터예요. 실제 서비스에서는 서버에서 받아요.
  const AREAS = [
    { name: "탄현동", dist: "내 위치", stops: 24 },
    { name: "일산동", dist: "0.8km", stops: 18 },
    { name: "주엽동", dist: "1.4km", stops: 21 },
    { name: "대화동", dist: "2.1km", stops: 16 },
    { name: "중산동", dist: "2.6km", stops: 12 },
  ];
  const ROUTES = [
    { no: "090", from: "탄현동", to: "대화역", stop: "탄현마을", m: 120 },
    { no: "033", from: "일산동", to: "주엽동", stop: "일산시장", m: 240 },
    { no: "870", from: "대화역", to: "탄현동", stop: "대화역", m: 380 },
  ];
  const MAX_AREAS = 3;

  const state = {
    priority: "region", // 홈에 저장된 기준
    draft: "region", // 우선순위 화면에서 고르는 중인 기준
    myLocation: true,
    km: 3,
    areas: ["탄현동"],
    routes: ["090", "033"],
    portal: false,
    rotateOk: false,
  };
  let sheetPick = "탄현동";
  const $ = (sel) => device.querySelector(sel);

  // 도움 우선순위
  function pickPriority(value) {
    state.draft = value;
    renderPriority();
  }
  function regionSummary() {
    const base = state.myLocation ? "내 위치 기준 · " : "";
    if (!state.areas.length) return state.myLocation ? `내 위치 기준 · ${state.km}km` : "고른 지역 없음";
    return `${base}${state.areas[0]}${state.areas.length > 1 ? ` 외 ${state.areas.length - 1}곳` : " 외 0곳"}`;
  }
  function routeSummary() {
    return state.routes.length ? `${state.routes.join(" · ")}번 노선` : "선택한 노선 없음";
  }
  function renderPriority() {
    device.querySelectorAll('[data-action="pick-priority"]').forEach((card) => {
      const on = card.dataset.value === state.draft;
      card.classList.toggle("is-on", on);
      card.setAttribute("aria-checked", on);
      card.querySelector(".radio").classList.toggle("is-on", on);
    });
    $('[data-summary="region"]').textContent = regionSummary();
    $('[data-summary="route"]').textContent = routeSummary();
  }
  function savePriority() {
    state.priority = state.draft;
    const card = document.getElementById("priority-card");
    const isRegion = state.priority === "region";
    card.querySelector('[data-priority="img"]').src = isRegion ? "assets/3d-map-pin.png" : "assets/3d-bus-shelter.png";
    card.querySelector('[data-priority="value"]').textContent = isRegion ? "우선 지역순" : "우선 노선순";
    card.querySelector('[data-priority="desc"]').textContent = isRegion
      ? (state.myLocation ? "내 위치 기준 · 가까운 지역먼저" : `${state.areas.join(" · ") || "고른 지역"} 먼저`)
      : (state.routes.length ? `${state.routes.join(" · ")}번 노선먼저` : "노선을 골라 주세요");
  }

  // 우선 지역
  function renderRegion() {
    $("#mylocation-check").classList.toggle("is-on", state.myLocation);
    $('[data-action="toggle-mylocation"]').setAttribute("aria-checked", state.myLocation);
    $("#map-box").classList.toggle("is-off", !state.myLocation);
    $("#map-box").style.setProperty("--range-scale", { 1: 0.55, 3: 1, 5: 1.25 }[state.km]);
    $("#km-row").classList.toggle("is-off", !state.myLocation);
    $("#km-row").querySelectorAll(".seg").forEach((b) => b.classList.toggle("is-on", Number(b.dataset.km) === state.km));
    $("#area-count").textContent = `${state.areas.length}/${MAX_AREAS}`;
    const full = state.areas.length >= MAX_AREAS;
    $("#area-chips").innerHTML =
      state.areas
        .map((n) => `<span class="pick-chip">${n}<button class="pick-chip__x" data-action="remove-area" data-name="${n}" aria-label="${n} 빼기">×</button></span>`)
        .join("") +
      `<button class="pick-chip pick-chip--add" data-go="region-sheet" ${full ? "disabled" : ""}>+ 지역 추가</button>`;
    renderPriority();
  }
  function renderAreaList(filter = "") {
    const list = AREAS.filter((a) => a.name.includes(filter.trim()));
    $("#area-near-count").textContent = `${list.length}곳`;
    $("#area-list").innerHTML = list
      .map((a) => {
        const on = a.name === sheetPick;
        const picked = state.areas.includes(a.name);
        return `<button class="area-item${on ? " is-on" : ""}${picked && !on ? " is-picked" : ""}" data-action="pick-area" data-name="${a.name}" role="radio" aria-checked="${on}">
          <span class="area-item__icon"><img src="assets/v2/${on ? "pin-line" : "pin-line-gray"}.png" alt="" /></span>
          <span class="area-item__text"><span class="area-item__title">${a.name}</span><span class="area-item__sub">${a.dist} · 정류장 <b>${a.stops}곳</b>${picked ? " · 고른 지역" : ""}</span></span>
          <span class="radio radio--lg${on ? " is-on" : ""}"></span>
        </button>`;
      })
      .join("") || `<p class="route-empty">‘${filter}’ 이름의 동네가 없어요</p>`;
  }
  function addArea() {
    if (sheetPick && !state.areas.includes(sheetPick) && state.areas.length < MAX_AREAS) state.areas.push(sheetPick);
    renderRegion();
    go("region");
  }

  // 우선 노선
  function toggleRoute(no) {
    state.routes = state.routes.includes(no) ? state.routes.filter((r) => r !== no) : [...state.routes, no];
    renderRoutes();
  }
  function renderRoutes(filter = "") {
    $("#route-count").textContent = state.routes.length;
    $("#route-chips").innerHTML = state.routes
      .map((no) => `<span class="pick-chip pick-chip--route">${no}<button class="pick-chip__x" data-action="toggle-route" data-no="${no}" aria-label="${no}번 빼기">×</button></span>`)
      .join("");
    const list = ROUTES.filter((r) => r.no.includes(filter.trim()));
    $("#route-list").innerHTML = list
      .map((r) => {
        const on = state.routes.includes(r.no);
        return `<div class="route-row${on ? " is-on" : ""}" data-action="toggle-route" data-no="${r.no}" role="checkbox" aria-checked="${on}" tabindex="0">
          <span class="route-row__no">${r.no}</span>
          <span class="route-row__text"><span class="route-row__title">${r.from} → ${r.to}</span><span class="route-row__sub">${r.stop}정류장 · ${r.m}m</span></span>
          <span class="check${on ? " is-on" : ""}"></span>
        </div>`;
      })
      .join("") || `<p class="route-empty">‘${filter}’번 노선이 주변에 없어요</p>`;
    renderPriority();
  }

  // 검색창
  device.addEventListener("input", (e) => {
    if (e.target.dataset.filter === "area") renderAreaList(e.target.value);
    if (e.target.dataset.filter === "route") renderRoutes(e.target.value);
  });

  // 안내 가이드 — '기본 원칙'은 피그마 그대로, 나머지 탭은 기존 화면(도움 상세 가이드 라인)을 바탕으로 쓴 초안이에요.
  const GUIDE = {
    basic: [
      { t: "이용자가 고른 표현으로 말해요", bad: "“저기 오른쪽이요”", good: "“오른쪽으로 다섯 걸음 가세요”" },
      { t: "한 번에 하나의 행동만", bad: "“가서 왼쪽 돌고 계단 내려가세요”", good: "“앞으로 세 걸음 가세요”" },
      { t: "위험은 먼저, 짧게", good: "“멈추세요. 앞에 계단이 있어요”" },
    ],
    direction: [
      { t: "방향은 이용자 기준으로", bad: "“화면 왼쪽으로 가세요”", good: "“몸 기준 왼쪽으로 도세요”" },
      { t: "거리는 걸음 수로 함께", bad: "“조금만 더 가세요”", good: "“약 여덟 걸음 남았어요”" },
      { t: "시계 방향도 좋아요", good: "“2시 방향에 정류장 표지판이 있어요”" },
    ],
    bus: [
      { t: "번호를 먼저 확인해요", bad: "“버스 왔어요, 타세요”", good: "“090번 버스가 도착했어요”" },
      { t: "문 위치를 알려요", good: "“앞문이 오른쪽 두 걸음 앞에 있어요”" },
      { t: "탑승할 때는 기다려요", good: "“계단이 두 칸 있어요. 천천히 오르세요”" },
    ],
    danger: [
      { t: "‘멈추세요’를 가장 먼저", bad: "“앞에 자전거가 오고 있으니까…”", good: "“멈추세요. 자전거가 지나가요”" },
      { t: "도로 쪽은 꼭 알려요", good: "“왼쪽은 차도예요. 오른쪽으로 붙어 걸어요”" },
      { t: "확실하지 않으면 기다려요", good: "“잠시만요. 다시 확인할게요”" },
    ],
  };
  function renderGuide(tab = "basic") {
    device.querySelectorAll('[data-action="guide-tab"]').forEach((b) => {
      b.classList.toggle("is-on", b.dataset.tab === tab);
      b.setAttribute("aria-selected", b.dataset.tab === tab);
    });
    $("#guide-list").innerHTML = GUIDE[tab]
      .map(
        (g, i) => `<article class="guide-card">
          <p class="guide-card__no">${String(i + 1).padStart(2, "0")}</p>
          <p class="guide-card__title">${g.t}</p>
          <ul class="guide-card__ex">${g.bad ? `<li class="bad">${g.bad}</li>` : ""}<li class="good">${g.good}</li></ul>
        </article>`
      )
      .join("");
  }

  // 1365 연결 (프로토타입이라 실제로 연결하지는 않아요)
  function toggle1365() {
    state.portal = !state.portal;
    const badge = $("#portal-badge");
    badge.textContent = state.portal ? "연결됨" : "연결 전";
    badge.classList.toggle("is-done", state.portal);
    $("#portal-desc").textContent = state.portal ? "봉사 시간이 자동으로 인증돼요" : "연결하면 봉사 시간이 인증돼요";
    $("#portal-btn").textContent = state.portal ? "연결 해제" : "연결하기";
    $("#portal-btn").className = state.portal ? "btn btn--secondary" : "btn btn--primary";
  }

  // 환경 점검
  function fixRotate() {
    if (state.rotateOk) return;
    state.rotateOk = true;
    const card = $("#env-rotate");
    card.classList.remove("is-warn");
    card.querySelector(".row-card__state").textContent = "정상";
    card.querySelector(".row-card__desc").textContent = "가로 화면으로 시야를 볼 수 있어요";
    $("#env-ring").style.setProperty("--done", 1);
    $("#env-num").textContent = "4/4";
    $("#env-title").innerHTML = "모든 준비가 끝났어요<br />이제 도움을 드릴 수 있어요";
  }
  // 마이크 막대: 화면이 열려 있는 동안 소리 크기처럼 움직여요 (실제 마이크는 쓰지 않아요)
  let meterId = null;
  function setMeter(on) {
    clearInterval(meterId);
    meterId = null;
    const bars = Array.from(device.querySelectorAll("#env-meter i"));
    const still = [6, 10, 16, 12, 20, 7, 6, 6];
    const paint = (lv) =>
      bars.forEach((b, i) => {
        b.style.height = lv[i] + "px";
        b.classList.toggle("is-on", i < 5 ? lv[i] > 5 : false);
      });
    paint(still);
    if (!on || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let t = 0;
    meterId = setInterval(() => {
      t += 1;
      const loud = (Math.sin(t / 3) + 1) / 2;
      paint(bars.map((_, i) => (i < 5 ? Math.round(6 + Math.random() * 14 * loud + i * 1.5) : 6 + Math.round(Math.random() * 2))));
    }, 140);
  }

  // 온보딩: 밀어서 넘기기 · 눌러서 넘기기
  let swipeX = null;
  device.addEventListener("pointerdown", (e) => {
    if (e.target.closest("[data-swipe]")) swipeX = e.clientX;
  });
  device.addEventListener("pointerup", (e) => {
    if (swipeX === null) return;
    const dx = e.clientX - swipeX;
    swipeX = null;
    if (!current) return;
    if (dx < -30 && current.dataset.next) go(current.dataset.next);
    else if (dx > 30 && current.dataset.prev && current.classList.contains("onboard")) go(current.dataset.prev);
    else if (Math.abs(dx) <= 30 && current.dataset.next) go(current.dataset.next);
  });

  function renderAll() {
    renderRegion();
    renderAreaList();
    renderRoutes();
    renderGuide();
    renderPriority();
    savePriority();
  }

  // ---------- 7. 음성 버튼: 안내 문장을 소리로 읽어 주기 ----------
  function say(text, el, cls) {
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR";
    u.rate = 1.05;
    if (el) el.classList.add(cls);
    u.onend = u.onerror = () => el && el.classList.remove(cls);
    speechSynthesis.speak(u);
  }
  function speak() {
    const card = current && current.querySelector(".voice-card");
    if (card) say(card.textContent.trim(), card, "is-speaking");
  }

  // ---------- 8. 클릭 처리 ----------
  document.addEventListener("click", (e) => {
    const goBtn = e.target.closest("[data-go]");
    if (goBtn && !goBtn.disabled) {
      go(goBtn.dataset.go);
      return;
    }
    const actionEl = e.target.closest("[data-action]");
    if (!actionEl) return;

    switch (actionEl.dataset.action) {
      case "start-timer":
        startTimer();
        go("detail");
        break;
      case "pick-priority":
        pickPriority(actionEl.dataset.value);
        break;
      case "save-priority":
        savePriority();
        go("home");
        break;
      case "toggle-mylocation":
        state.myLocation = !state.myLocation;
        renderRegion();
        break;
      case "pick-km":
        state.km = Number(actionEl.dataset.km);
        renderRegion();
        break;
      case "remove-area":
        state.areas = state.areas.filter((n) => n !== actionEl.dataset.name);
        renderRegion();
        break;
      case "pick-area":
        sheetPick = actionEl.dataset.name;
        renderAreaList(device.querySelector('[data-filter="area"]').value);
        break;
      case "add-area":
        addArea();
        break;
      case "toggle-route":
        toggleRoute(actionEl.dataset.no);
        break;
      case "guide-tab":
        renderGuide(actionEl.dataset.tab);
        break;
      case "connect-1365":
        toggle1365();
        break;
      case "test-speaker":
        say("안녕하세요. 가늠 소리 점검이에요. 잘 들리시나요?", actionEl, "is-playing");
        break;
      case "fix-rotate":
        fixRotate();
        break;
      case "open-dialog":
        document.getElementById(actionEl.dataset.dialog).hidden = false;
        break;
      case "close-dialog":
        actionEl.closest(".dialog-layer").hidden = true;
        break;
      case "next":
        if (current && current.dataset.next) go(current.dataset.next);
        break;
      case "speak":
        speak();
        break;
      case "toggle-ar": {
        const off = current.classList.toggle("ar-off");
        actionEl.classList.toggle("is-on", !off);
        break;
      }
    }
  });

  // 키보드: ← → 로 흐름 이동, Esc 로 팝업 닫기
  document.addEventListener("keydown", (e) => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches('[role="button"], [role="radio"], [role="checkbox"]')) {
      e.preventDefault();
      e.target.click();
      return;
    }
    if (e.target.matches("input")) return;
    if (e.key === "Escape") {
      device.querySelectorAll(".screen.is-active .dialog-layer[id]").forEach((d) => (d.hidden = true));
      return;
    }
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const i = screens.indexOf(current);
    const j = e.key === "ArrowRight" ? Math.min(screens.length - 1, i + 1) : Math.max(0, i - 1);
    go(screens[j].dataset.screen);
  });

  // 주소 끝의 #화면이름 이 바뀌면 그 화면으로 (예: index.html#detail)
  window.addEventListener("hashchange", () => go(location.hash.slice(1)));

  // ---------- 시작 ----------
  renderTimer();
  const start = location.hash.slice(1);
  renderAll();
  go(screens.some((s) => s.dataset.screen === start) ? start : "splash");
})();
