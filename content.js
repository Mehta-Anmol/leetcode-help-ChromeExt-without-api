(function () {
  const EXT_ID = "lh-helper";
  const STORAGE_PREFIX = "lh_progress_";
  const BUTTONS = [
    { id: "ds", label: "Show Data Structures" },
    { id: "algo", label: "Show Algorithm Type" },
    { id: "steps", label: "Show Approach Steps" },
    { id: "code", label: "Show Code Solution" },
    { id: "complexity", label: "Show Complexity" },
  ];

  let currentSlug = null;
  let db = null; // loaded solutions
  let solution = null; // current problem solution object
  let container = null;

  init();

  function init() {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", bootstrap);
    } else {
      bootstrap();
    }

    const observer = new MutationObserver(() => {
      const slug = getProblemSlug();
      if (slug && slug !== currentSlug) {
        currentSlug = slug;
        teardown();
        bootstrap();
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
    });
  }

  async function bootstrap() {
    currentSlug = getProblemSlug();
    if (!currentSlug) return;

    try {
      db = db || (await loadDatabase());
    } catch (err) {
      console.warn("Failed to load solutions.json:", err);
      return;
    }

    solution = findSolution(db, currentSlug);
    mountUI();
    restoreProgress();
  }

  function teardown() {
    const el = document.getElementById(EXT_ID);
    if (el) el.remove();
  }

  function getProblemSlug() {
    try {
      const path = location.pathname; // /problems/two-sum/...
      const parts = path.split("/").filter(Boolean);
      const idx = parts.indexOf("problems");
      if (idx >= 0 && parts.length > idx + 1) {
        const slug = parts[idx + 1].toLowerCase();
        if (slug && slug !== "problems") return slug;
      }
    } catch (_) {}
    return null;
  }

  async function loadDatabase() {
    const url = chrome.runtime.getURL("solutions.json");
    const res = await fetch(url, { cache: "no-cache" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  function findSolution(database, slug) {
    if (!Array.isArray(database)) return null;
    return database.find((s) => s.problemName.toLowerCase() === slug) || null;
  }

  function mountUI() {
    const host = findInsertionPoint();
    if (!host) return;

    container = document.createElement("div");
    container.id = EXT_ID;
    container.innerHTML = `
      <div class="lh-header">
        <div class="lh-title">Solution Helper</div>
        <div class="lh-status" aria-live="polite"></div>
      </div>
      <div class="lh-buttons"></div>
      <div class="lh-content"></div>
    `;

    host.parentNode.insertBefore(container, host.nextSibling);

    renderButtons();
  }

  function findInsertionPoint() {
    const selectors = [
      '[data-key="description-content"]',
      '[data-cy="question-content"]',
      'div[data-track-load*="description"]',
      "article",
      "main",
    ];
    for (const sel of selectors) {
      const el = document.querySelector(sel);
      if (el) return el;
    }
    return document.body;
  }

  function renderButtons() {
    const btnRow = container.querySelector(".lh-buttons");
    btnRow.innerHTML = "";

    BUTTONS.forEach((b, i) => {
      const btn = document.createElement("button");
      btn.className = "lh-btn";
      btn.textContent = b.label;
      btn.dataset.stepIndex = String(i);
      btn.disabled = i > 0;
      btn.addEventListener("click", onStepClick);
      btnRow.appendChild(btn);
    });
  }

  async function onStepClick(e) {
    const btn = e.currentTarget;
    const stepIndex = parseInt(btn.dataset.stepIndex, 10);

    const progress = await getStoredProgress();
    const openSet = new Set(progress.open || []);

    // Toggle behavior: if open -> hide; else -> reveal
    if (isStepOpen(stepIndex)) {
      hideStep(stepIndex);
      btn.classList.remove("active");
      openSet.delete(stepIndex);
    } else {
      if (!solution) {
        showStatus("No local entry found for this problem.");
        return;
      }
      revealStep(stepIndex);
      btn.classList.add("active");
      openSet.add(stepIndex);
      // Progressive unlock based on max
      if (stepIndex >= (progress.max ?? -1)) {
        progress.max = stepIndex;
        enableNext(stepIndex + 1);
      }
    }

    await setStoredProgress({
      max: typeof progress.max === "number" ? progress.max : -1,
      open: Array.from(openSet).sort((a, b) => a - b),
    });
  }

  function showStatus(text) {
    const s = container.querySelector(".lh-status");
    s.textContent = text || "";
    if (text) setTimeout(() => (s.textContent = ""), 2000);
  }

  function sectionSelector(stepIndex) {
    return `.lh-section[data-step="${stepIndex}"]`;
  }

  function isStepOpen(stepIndex) {
    return Boolean(container.querySelector(sectionSelector(stepIndex)));
  }

  function revealStep(stepIndex) {
    const area = container.querySelector(".lh-content");
    const section = document.createElement("section");
    section.className = "lh-section";
    section.setAttribute("data-step", String(stepIndex));

    const title = document.createElement("div");
    title.className = "lh-section-title";

    const body = document.createElement("div");
    body.className = "lh-section-body";

    switch (stepIndex) {
      case 0: {
        title.textContent = "Data Structures";
        const list = document.createElement("ul");
        (solution.dataStructures || []).forEach((ds) => {
          const li = document.createElement("li");
          li.textContent = ds;
          list.appendChild(li);
        });
        body.appendChild(list);
        break;
      }
      case 1: {
        title.textContent = "Algorithm Type";
        body.textContent = solution.algorithm || "";
        break;
      }
      case 2: {
        title.textContent = "Approach Steps";
        const list = document.createElement("ol");
        (solution.steps || []).forEach((st) => {
          const li = document.createElement("li");
          li.textContent = st;
          list.appendChild(li);
        });
        body.appendChild(list);
        break;
      }
      case 3: {
        title.textContent = "Code Solution";
        const pre = document.createElement("pre");
        const code = document.createElement("code");
        code.textContent = solution.code || "";
        pre.appendChild(code);
        body.appendChild(pre);
        break;
      }
      case 4: {
        title.textContent = "Complexity";
        const p1 = document.createElement("div");
        p1.textContent = `Time: ${solution.timeComplexity || ""}`;
        const p2 = document.createElement("div");
        p2.textContent = `Space: ${solution.spaceComplexity || ""}`;
        body.appendChild(p1);
        body.appendChild(p2);
        break;
      }
    }

    section.appendChild(title);
    section.appendChild(body);
    area.appendChild(section);
    area.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function hideStep(stepIndex) {
    const section = container.querySelector(sectionSelector(stepIndex));
    if (section) section.remove();
  }

  function enableNext(nextIndex) {
    const buttons = container.querySelectorAll(".lh-btn");
    buttons.forEach((b, i) => {
      if (i === nextIndex) b.disabled = false;
    });
  }

  function getProgressKey() {
    return STORAGE_PREFIX + currentSlug;
  }

  function getStoredProgress() {
    return new Promise((resolve) => {
      const key = getProgressKey();
      chrome.storage.local.get([key], (res) => {
        const val = res[key];
        if (typeof val === "number") {
          resolve({
            max: val,
            open: Array.from({ length: val + 1 }, (_, i) => i),
          });
          return;
        }
        if (val && typeof val === "object") {
          resolve({
            max: typeof val.max === "number" ? val.max : -1,
            open: Array.isArray(val.open) ? val.open : [],
          });
          return;
        }
        resolve({ max: -1, open: [] });
      });
    });
  }

  function setStoredProgress(progress) {
    return new Promise((resolve) => {
      const key = getProgressKey();
      chrome.storage.local.set({ [key]: progress }, resolve);
    });
  }

  async function restoreProgress() {
    // On each load, reset to initial state: no sections open, only first button enabled.
    await setStoredProgress({ max: -1, open: [] });

    // Clear any existing content (safety on dynamic navigations)
    const content = container.querySelector(".lh-content");
    if (content) content.innerHTML = "";

    const buttons = container.querySelectorAll(".lh-btn");
    buttons.forEach((b, i) => {
      b.disabled = i > 0;
      b.classList.remove("active");
    });

    if (!solution) {
      showStatus("No local solution found for this problem.");
    }
  }
})();
