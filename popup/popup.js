const startBtn = document.getElementById("startBtn");
const stopBtn = document.getElementById("stopBtn");
const timerEl = document.getElementById("timer");

startBtn.onclick = () => {
  chrome.runtime.sendMessage({ type: "START_FOCUS" });
};

stopBtn.onclick = () => {
  chrome.runtime.sendMessage({ type: "STOP_FOCUS" });
};

setInterval(() => {
  chrome.runtime.sendMessage(
    { type: "GET_TIMER_STATE" },
    (state) => {
      if (!state) return;

      const minutes = Math.floor(state.timeLeft / 60);
      const seconds = state.timeLeft % 60;

      timerEl.textContent =
        `${minutes}:${seconds.toString().padStart(2, "0")}`;
    }
  );
}, 1000);

const dashboardBtn = document.getElementById("dashboardBtn");

dashboardBtn.onclick = () => {
  chrome.runtime.openOptionsPage();
};
        