const DEBUG = true;

// --------------------
// Core focus timer state
// --------------------
let focusActive = false;
let focusTabId = null;

const TIMER_DURATION = 25 * 60;
let timeLeft = TIMER_DURATION;
let timerId = null;

// --------------------
// Window / tracking
// --------------------
let windowFocused = true;
let lastLoggedFocusState = null;

DEBUG && console.log("[FG][BG] Service worker loaded");

// --------------------
// Utilities
// --------------------
function getTodayKey() {
  return new Date().toISOString().split("T")[0];
}

function getDomain(url) {
  try {
    if (!url || !url.startsWith("http")) return null;
    return new URL(url).hostname.replace("www.", "");
  } catch {
    return null;
  }
}

// --------------------
// REALTIME TRACKING (MV3 SAFE)
// --------------------
chrome.runtime.onInstalled.addListener(() => {
  chrome.alarms.create("realtimeTracker", {
    periodInMinutes: 1 / 60
  });
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== "realtimeTracker") return;
  if (!windowFocused) return;

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (!tabs || !tabs[0] || !tabs[0].url) return;

    const domain = getDomain(tabs[0].url);
    if (!domain) return;

    recordTimeSpent(domain, 1);
  });
});

// --------------------
// MESSAGE HANDLER
// --------------------
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

  if (msg.type !== "GET_TIMER_STATE") {
    DEBUG && console.log("[FG][BG] Message received", msg.type);
  }

  if (msg.type === "START_FOCUS") startFocusTimer();
  if (msg.type === "STOP_FOCUS") stopFocusTimer();

  // Whitelist management
  if (msg.type === "ADD_WHITELIST") {
    updateWhitelist(msg.domain, true);
  }

  if (msg.type === "REMOVE_WHITELIST") {
    updateWhitelist(msg.domain, false);
  }

  if (msg.type === "GET_TIMER_STATE") {
    if (lastLoggedFocusState !== focusActive) {
      DEBUG && console.log("[FG][BG] Focus state changed", { focusActive });
      lastLoggedFocusState = focusActive;
    }
    sendResponse({ focusActive, timeLeft });
  }

  return true;
});

// --------------------
// Focus timer logic
// --------------------
function startFocusTimer() {
  if (focusActive) return;

  focusActive = true;
  DEBUG && console.log("[FG][BG] Focus started");

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs && tabs[0]) focusTabId = tabs[0].id;
  });

  timerId = setInterval(() => {
    timeLeft--;
    if (timeLeft <= 0) {
      saveFocusSession(TIMER_DURATION / 60);
      stopFocusTimer();
      notify("Focus session complete 🎉");
    }
  }, 1000);
}

function stopFocusTimer() {
  if (!focusActive && !timerId) return;

  const focusedMinutes = Math.floor(
    (TIMER_DURATION - timeLeft) / 60
  );

  if (focusActive && focusedMinutes > 0) {
    saveFocusSession(focusedMinutes);
  }

  focusActive = false;
  focusTabId = null;
  clearInterval(timerId);
  timerId = null;
  timeLeft = TIMER_DURATION;

  DEBUG && console.log("[FG][BG] Focus stopped");
}

// --------------------
// Focus session storage
// --------------------
function saveFocusSession(minutes) {
  const today = getTodayKey();

  chrome.storage.local.get(["focusHistory"], (data) => {
    const history = data.focusHistory || {};

    if (!history[today]) {
      history[today] = { focusMinutes: 0, sessions: 0 };
    }

    history[today].focusMinutes += minutes;
    history[today].sessions += 1;

    chrome.storage.local.set({ focusHistory: history }, () => {
      updateStreak(history);
    });
  });
}

function updateStreak(focusHistory) {
  const todayKey = getTodayKey();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayKey = yesterday.toISOString().split("T")[0];

  chrome.storage.local.get(["streak"], (data) => {
    let streak = data.streak || 0;
    streak = focusHistory[yesterdayKey] ? streak + 1 : 1;
    chrome.storage.local.set({ streak });
  });
}

// --------------------
// WHITELIST LOGIC (NEW)
// --------------------
function updateWhitelist(domain, allowed) {
  if (!domain) return;

  chrome.storage.local.get(["whitelist"], (data) => {
    const whitelist = data.whitelist || {};

    if (allowed) {
      whitelist[domain] = true;
    } else {
      delete whitelist[domain];
    }

    chrome.storage.local.set({ whitelist }, () => {
      DEBUG && console.log("[FG][BG] Whitelist updated", whitelist);
    });
  });
}

function isWhitelisted(domain, cb) {
  chrome.storage.local.get(["whitelist"], (data) => {
    cb(!!data.whitelist?.[domain]);
  });
}

// --------------------
// Site usage tracking
// --------------------
function recordTimeSpent(domain, seconds) {
  if (!domain || seconds <= 0) return;

  chrome.storage.local.get(
    ["siteUsage", "focusSiteUsage"],
    (data) => {
      const siteUsage = data.siteUsage || {};
      const focusUsage = data.focusSiteUsage || {};

      siteUsage[domain] = (siteUsage[domain] || 0) + seconds;

      if (focusActive) {
        isWhitelisted(domain, (allowed) => {
          if (!allowed) {
            focusUsage[domain] = (focusUsage[domain] || 0) + seconds;
            chrome.storage.local.set({
              siteUsage,
              focusSiteUsage: focusUsage
            });
          } else {
            chrome.storage.local.set({ siteUsage });
          }
        });
      } else {
        chrome.storage.local.set({ siteUsage });
      }
    }
  );
}

// --------------------
// Window focus tracking
// --------------------
chrome.windows.onFocusChanged.addListener((windowId) => {
  windowFocused = windowId !== chrome.windows.WINDOW_ID_NONE;
});

// --------------------
// Notifications
// --------------------
function notify(message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: "assets/icon.png",
    title: "Focus Guardian",
    message
  });
}
