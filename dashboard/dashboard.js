// --------------------
// DEBUG
// --------------------
console.log("Chart loaded?", typeof Chart);

window.DEBUG = window.DEBUG ?? true;
DEBUG && console.log("[FG][DASH] Dashboard loaded");

// --------------------
// Chart instances
// --------------------
let siteUsageChart = null;
let dailyFocusChart = null;

// --------------------
// DOM refs
// --------------------
const siteUsageList = document.getElementById("siteUsageList");
const focusUsageList = document.getElementById("focusUsageList");
const themeToggle = document.getElementById("themeToggle");

const whitelistList = document.getElementById("whitelistList");
const whitelistInput = document.getElementById("whitelistInput");
const addWhitelistBtn = document.getElementById("addWhitelistBtn");

const refreshBtn = document.getElementById("refreshDataBtn");
const exportBtn = document.getElementById("exportDataBtn");
const resetBtn = document.getElementById("resetDataBtn");

// --------------------
// EXPORT CSV
// --------------------
function exportToCSV(data) {
  const rows = [];

  rows.push(["Date", "Focus Minutes", "Sessions"]);
  Object.entries(data.focusHistory || {}).forEach(([date, d]) => {
    rows.push([date, d.focusMinutes, d.sessions]);
  });

  rows.push([]);
  rows.push(["Domain", "Total Seconds"]);
  Object.entries(data.siteUsage || {}).forEach(([domain, sec]) => {
    rows.push([domain, sec]);
  });

  rows.push([]);
  rows.push(["Domain", "Focus Seconds"]);
  Object.entries(data.focusSiteUsage || {}).forEach(([domain, sec]) => {
    rows.push([domain, sec]);
  });

  const csv = rows.map(r => r.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv" });
  const url = URL.createObjectURL(blob);

  const a = document.createElement("a");
  a.href = url;
  a.download = "focus_guardian_data.csv";
  a.click();

  URL.revokeObjectURL(url);
}

exportBtn?.addEventListener("click", () => {
  chrome.storage.local.get(
    ["focusHistory", "siteUsage", "focusSiteUsage"],
    exportToCSV
  );
});

// --------------------
// RESET DATA
// --------------------
resetBtn?.addEventListener("click", () => {
  if (!confirm("This will delete all tracking data. Continue?")) return;

  chrome.storage.local.remove(
    ["focusHistory", "siteUsage", "focusSiteUsage", "streak"],
    () => loadAndRender()
  );
});

// --------------------
// LOAD + RENDER (CORE PIPELINE)
// --------------------
function loadAndRender() {
  chrome.storage.local.get(
    ["streak", "focusHistory", "siteUsage", "focusSiteUsage", "whitelist"],
    (data) => {
      renderStats(data);
      renderSiteUsage(data.siteUsage, siteUsageList);
      renderSiteUsage(data.focusSiteUsage, focusUsageList);
      renderWhitelist(data.whitelist);

      renderSiteUsageChart(data.siteUsage);
      renderDailyFocusChart(data.focusHistory);

      // UX Enhancements
      const todayKey = new Date().toISOString().split("T")[0];
      const todayFocus = data.focusHistory?.[todayKey]?.focusMinutes || 0;

      const distractionSeconds = Object.values(
        data.focusSiteUsage || {}
      ).reduce((a, b) => a + b, 0);

      updateFocusStatus(todayFocus > 0);

      const scoreEl = document.getElementById("focusScore");
      if (scoreEl) {
        scoreEl.textContent = calculateFocusScore(
          todayFocus,
          distractionSeconds
        );
      }
    }
  );
}

// --------------------
// INITIAL LOAD
// --------------------
loadAndRender();

// --------------------
// LIVE STORAGE UPDATES
// --------------------
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;

  if (
    changes.siteUsage ||
    changes.focusSiteUsage ||
    changes.focusHistory ||
    changes.streak ||
    changes.whitelist
  ) {
    loadAndRender();
  }
});

// --------------------
// STATS
// --------------------
function renderStats(data) {
  const streak = data.streak || 0;
  const history = data.focusHistory || {};

  let totalMinutes = 0;
  let totalSessions = 0;

  const todayKey = new Date().toISOString().split("T")[0];
  const todayData = history[todayKey] || { focusMinutes: 0 };

  Object.values(history).forEach(d => {
    totalMinutes += d.focusMinutes || 0;
    totalSessions += d.sessions || 0;
  });

  document.getElementById("streak").textContent = `${streak} days`;
  document.getElementById("totalFocus").textContent = `${totalMinutes} mins`;
  document.getElementById("todayFocus").textContent = `${todayData.focusMinutes} mins`;
  document.getElementById("totalSessions").textContent = totalSessions;
}

// --------------------
// FOCUS STATUS + SCORE
// --------------------
function updateFocusStatus(active) {
  const text = document.getElementById("focusStatus");
  const container = text?.parentElement;
  if (!text || !container) return;

  if (active) {
    text.textContent = "Focus active";
    container.classList.add("active");
  } else {
    text.textContent = "Focus inactive";
    container.classList.remove("active");
  }
}

function calculateFocusScore(focusMinutes, distractionSeconds) {
  const total = focusMinutes * 60 + distractionSeconds;
  if (total === 0) return "--";
  return Math.min(100, Math.round((focusMinutes * 60 / total) * 100));
}

// --------------------
// SITE USAGE LIST
// --------------------
function renderSiteUsage(usage = {}, container) {
  if (!container) return;
  container.innerHTML = "";

  const entries = Object.entries(usage).sort((a, b) => b[1] - a[1]);
  if (entries.length === 0) {
    container.innerHTML = "<p>No data yet</p>";
    return;
  }

  entries.forEach(([domain, seconds]) => {
    const row = document.createElement("div");
    row.className = "usage-row";

    row.innerHTML = `
      <span class="domain">${domain}</span>
      <span class="time">
        ${seconds < 60 ? seconds + "s" : Math.floor(seconds / 60) + " min"}
      </span>
    `;

    container.appendChild(row);
  });
}

// --------------------
// WHITELIST
// --------------------
function renderWhitelist(whitelist = {}) {
  whitelistList.innerHTML = "";

  const domains = Object.keys(whitelist);
  if (domains.length === 0) {
    whitelistList.innerHTML = "<p>No allowed sites</p>";
    return;
  }

  domains.forEach(domain => {
    const row = document.createElement("div");
    row.className = "usage-row";

    row.innerHTML = `
      <span class="domain">${domain}</span>
      <button>Remove</button>
    `;

    row.querySelector("button").onclick = () => {
      chrome.runtime.sendMessage({ type: "REMOVE_WHITELIST", domain });
    };

    whitelistList.appendChild(row);
  });
}

addWhitelistBtn?.addEventListener("click", () => {
  const domain = whitelistInput.value.trim().toLowerCase();
  if (!domain) return;

  chrome.runtime.sendMessage({ type: "ADD_WHITELIST", domain });
  whitelistInput.value = "";
});

// --------------------
// CHARTS
// --------------------
function renderSiteUsageChart(siteUsage = {}) {
  const ctx = document.getElementById("siteUsageChart");
  if (!ctx) return;

  const entries = Object.entries(siteUsage)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);

  if (siteUsageChart) siteUsageChart.destroy();

  siteUsageChart = new Chart(ctx, {
    type: "pie",
    data: {
      labels: entries.map(e => e[0]),
      datasets: [{
        data: entries.map(e => Math.floor(e[1] / 60)),
        backgroundColor: [
          "#4f46e5", "#22c55e", "#f59e0b",
          "#ef4444", "#06b6d4", "#8b5cf6"
        ]
      }]
    },
    options: { plugins: { legend: { position: "bottom" } } }
  });
}

function renderDailyFocusChart(focusHistory = {}) {
  const ctx = document.getElementById("dailyFocusChart");
  if (!ctx) return;

  const labels = [];
  const data = [];

  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = d.toISOString().split("T")[0];

    labels.push(d.toLocaleDateString(undefined, { weekday: "short" }));
    data.push(focusHistory[key]?.focusMinutes || 0);
  }

  if (dailyFocusChart) dailyFocusChart.destroy();

  dailyFocusChart = new Chart(ctx, {
    type: "bar",
    data: {
      labels,
      datasets: [{
        label: "Focus (min)",
        data,
        backgroundColor: "#22c55e"
      }]
    },
    options: { scales: { y: { beginAtZero: true } } }
  });
}

// --------------------
// THEME
// --------------------
function applyTheme(theme) {
  document.body.classList.remove("dark");
  if (theme === "dark") document.body.classList.add("dark");

  if (theme === "system" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches) {
    document.body.classList.add("dark");
  }
}

function loadTheme() {
  chrome.storage.local.get(["theme"], data => {
    const theme = data.theme || "system";
    applyTheme(theme);
    themeToggle.checked = theme === "dark";
  });
}

themeToggle?.addEventListener("change", () => {
  const theme = themeToggle.checked ? "dark" : "light";
  chrome.storage.local.set({ theme }, () => applyTheme(theme));
});

loadTheme();

// --------------------
// VISIBILITY + MANUAL REFRESH
// --------------------
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") loadAndRender();
});

refreshBtn?.addEventListener("click", () => loadAndRender());
