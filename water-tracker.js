const hourList = document.querySelector("#hour-list");
const todayDate = document.querySelector("#today-date");
const pointsTotal = document.querySelector("#points-total");
const completedGlasses = document.querySelector("#completed-glasses");
const volumeText = document.querySelector("#volume-text");
const progressPercent = document.querySelector("#progress-percent");
const progressBar = document.querySelector("#progress-bar");
const waterProgress = document.querySelector("#water-progress");
const scheduleCount = document.querySelector("#schedule-count");
const enableReminders = document.querySelector("#enable-reminders");
const reminderStatus = document.querySelector("#reminder-status");
const toast = document.querySelector("#toast");

const DATA_KEY = "hourly-water-tracker";
const POINTS_KEY = "hourly-water-points";
const REMINDER_KEY = "hourly-water-reminders-enabled";
const todayKey = new Date().toISOString().slice(0, 10);
const START_HOUR = 8;
const DAILY_GOAL = 8;
const POINTS_PER_GLASS = 10;

let data = loadData();
let totalPoints = Number(localStorage.getItem(POINTS_KEY)) || 0;
let reminderEnabled = localStorage.getItem(REMINDER_KEY) === "true";
let audioContext;
let toastTimer;

todayDate.textContent = new Intl.DateTimeFormat("en-US", {
  weekday: "long",
  month: "long",
  day: "numeric"
}).format(new Date());

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(DATA_KEY));
    if (saved?.date === todayKey && Array.isArray(saved.slots)) {
      return saved;
    }
  } catch {
    // Start a fresh day when stored data is invalid.
  }

  return {
    date: todayKey,
    slots: createSchedule()
  };
}

function createSchedule() {
  return Array.from({ length: DAILY_GOAL }, (_, index) => ({
    id: `glass-${index}`,
    hour: START_HOUR + index,
    status: "pending",
    extraFor: null
  }));
}

function saveData() {
  localStorage.setItem(DATA_KEY, JSON.stringify(data));
}

function formatHour(hour) {
  const date = new Date();
  date.setHours(hour, 0, 0, 0);
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit"
  }).format(date);
}

function formatHourShort(hour) {
  const date = new Date();
  date.setHours(hour, 0, 0, 0);
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric"
  }).format(date);
}

function render() {
  hourList.replaceChildren();

  data.slots.forEach((slot) => {
    const item = document.createElement("article");
    item.className = `hour-item ${slot.status}`;

    const currentHour = new Date().getHours();
    if (slot.hour === currentHour && slot.status === "pending") {
      item.classList.add("current");
    }

    const time = document.createElement("div");
    time.className = "hour-time";
    const timeValue = document.createElement("strong");
    timeValue.textContent = formatHourShort(slot.hour);
    const glassLabel = document.createElement("span");
    glassLabel.textContent = slot.extraFor ? "Extra" : "250 ml";
    time.append(timeValue, glassLabel);

    const details = document.createElement("div");
    details.className = "hour-details";
    const title = document.createElement("strong");
    title.textContent = slot.extraFor ? "Make-up glass" : "Hourly glass";
    const status = document.createElement("span");
    status.className = "status-badge";
    status.textContent =
      slot.status === "completed"
        ? "Completed"
        : slot.status === "missed"
          ? "Not completed"
          : "Waiting";
    details.append(title, status);

    const actions = document.createElement("div");
    actions.className = "hour-actions";

    if (slot.status === "completed") {
      const undo = document.createElement("button");
      undo.type = "button";
      undo.className = "undo-button";
      undo.textContent = "Not completed";
      undo.addEventListener("click", () => markIncomplete(slot.id));
      actions.appendChild(undo);
    } else {
      const complete = document.createElement("button");
      complete.type = "button";
      complete.className = "complete-button";
      complete.textContent = "Completed";
      complete.addEventListener("click", () => markComplete(slot.id));
      actions.appendChild(complete);

      if (slot.status !== "missed") {
        const missed = document.createElement("button");
        missed.type = "button";
        missed.textContent = "Not completed";
        missed.addEventListener("click", () => markMissed(slot.id));
        actions.appendChild(missed);
      }
    }

    item.append(time, details, actions);
    hourList.appendChild(item);
  });

  updateSummary();
}

function updateSummary() {
  const completed = data.slots.filter((slot) => slot.status === "completed").length;
  const percentage = Math.min(100, Math.round((completed / DAILY_GOAL) * 100));
  const volume = completed * 0.25;

  completedGlasses.textContent = completed;
  volumeText.textContent = `${volume.toFixed(2).replace(/0$/, "")} of 2 litres`;
  progressPercent.textContent = `${percentage}%`;
  progressBar.style.width = `${percentage}%`;
  waterProgress.style.setProperty("--progress", `${percentage * 3.6}deg`);
  waterProgress.setAttribute("aria-label", `${percentage}% of daily water goal`);
  pointsTotal.textContent = totalPoints;
  scheduleCount.textContent = `${data.slots.length} ${data.slots.length === 1 ? "glass" : "glasses"}`;
}

function markComplete(id) {
  const slot = data.slots.find((item) => item.id === id);
  if (!slot || slot.status === "completed") return;

  if (slot.status === "missed") {
    const makeUp = data.slots.find((item) => item.extraFor === id);
    if (makeUp) {
      if (makeUp.status === "completed") {
        totalPoints -= POINTS_PER_GLASS;
      }
      data.slots = data.slots.filter((item) => item.id !== makeUp.id);
    }
  }

  slot.status = "completed";
  totalPoints += POINTS_PER_GLASS;
  saveProgress();
  showToast("+10 points — glass completed!");
}

function markIncomplete(id) {
  const slot = data.slots.find((item) => item.id === id);
  if (!slot || slot.status !== "completed") return;

  slot.status = "missed";
  totalPoints -= POINTS_PER_GLASS;
  addMakeUpSlot(slot);
  saveProgress();
  showToast("Glass marked incomplete. An extra hour was added.");
}

function markMissed(id) {
  const slot = data.slots.find((item) => item.id === id);
  if (!slot || slot.status === "missed") return;

  slot.status = "missed";
  addMakeUpSlot(slot);
  saveProgress();
  showToast("Not completed. An extra hour was added.");
}

function addMakeUpSlot(slot) {
  if (data.slots.some((item) => item.extraFor === slot.id)) return;

  const latestHour = Math.max(...data.slots.map((item) => item.hour));
  data.slots.push({
    id: `makeup-${slot.id}-${Date.now()}`,
    hour: latestHour + 1,
    status: "pending",
    extraFor: slot.id
  });
}

function saveProgress() {
  saveData();
  localStorage.setItem(POINTS_KEY, String(totalPoints));
  render();
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 2800);
}

async function enableAlarm() {
  if ("Notification" in window && Notification.permission === "default") {
    await Notification.requestPermission();
  }

  reminderEnabled = true;
  localStorage.setItem(REMINDER_KEY, "true");
  updateReminderUI();
  await initializeAudio();
  showToast("Hourly reminders enabled.");
}

async function initializeAudio() {
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) return;

  audioContext = audioContext || new AudioContextClass();
  if (audioContext.state === "suspended") {
    await audioContext.resume();
  }
}

function playAlarm() {
  if (!audioContext) return;

  const now = audioContext.currentTime;
  [0, 0.16, 0.32].forEach((delay) => {
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.frequency.value = 880;
    oscillator.type = "sine";
    gain.gain.setValueAtTime(0.12, now + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.12);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start(now + delay);
    oscillator.stop(now + delay + 0.12);
  });
}

function checkReminders() {
  if (!reminderEnabled) return;

  const now = new Date();
  const slot = data.slots.find(
    (item) => item.hour === now.getHours() && item.status === "pending"
  );
  if (!slot) return;

  const alarmKey = `${todayKey}-${now.getHours()}`;
  if (sessionStorage.getItem("last-water-alarm") === alarmKey) return;

  sessionStorage.setItem("last-water-alarm", alarmKey);
  playAlarm();
  showToast(`Time for your ${slot.extraFor ? "make-up" : "hourly"} glass of water.`);

  if ("Notification" in window && Notification.permission === "granted") {
    new Notification("Time to drink water", {
      body: "Drink a 250 ml glass and mark it completed.",
      icon: "data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><text y='20' font-size='20'>💧</text></svg>"
    });
  }
}

function updateReminderUI() {
  enableReminders.classList.toggle("enabled", reminderEnabled);
  enableReminders.textContent = reminderEnabled ? "Alarms enabled" : "Enable alarms";
  reminderStatus.textContent = reminderEnabled
    ? "Reminders are active while this page stays open."
    : "Enable alerts to get notified at each hour.";
}

enableReminders.addEventListener("click", enableAlarm);

saveData();
render();
updateReminderUI();
setInterval(checkReminders, 30000);
