async function ensureContentScript(tabId) {
  try {
    await chrome.tabs.sendMessage(tabId, { action: "ping" });
  } catch (e) {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"],
    });

    await chrome.scripting.insertCSS({
      target: { tabId },
      files: ["hide.css"],
    });
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  const toggleProtection = document.getElementById("toggleProtection");
  const statusLabel = document.getElementById("statusLabel");

  const inputs = document.querySelectorAll(
    "#actionHide, #actionHighlight, #youtube, #twitter, #facebook"
  );

  function setInputsDisabled(state) {
    inputs.forEach((input) => (input.disabled = state));
  }

  try {
    const result = await chrome.storage.sync.get(["protectionEnabled"]);
    const isEnabled = result.protectionEnabled || false;

    toggleProtection.checked = isEnabled;
    if (isEnabled) {
      statusLabel.textContent = "Proteksi: ON";
      setInputsDisabled(false);
    } else {
      statusLabel.textContent = "Proteksi: OFF";
      setInputsDisabled(true);
    }
    const counter = await chrome.storage.local.get(["hiddenCount"]);
    lastDetection.textContent =
      counter.hiddenCount && counter.hiddenCount > 0
        ? `${counter.hiddenCount} Postingan Disembunyikan.`
        : "Belum ada deteksi.";
  } catch (error) {
    console.error("Error loading settings:", error);
    statusLabel.textContent = "Proteksi: ERROR";
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.hiddenCount) {
      const newValue = changes.hiddenCount.newValue || 0;
      lastDetection.textContent =
        newValue > 0
          ? `${newValue} Postingan Disembunyikan.`
          : "Belum ada deteksi.";
    }
  });

  toggleProtection.addEventListener("change", async () => {
    try {
      if (toggleProtection.checked) {
        statusLabel.textContent = "Proteksi: ON";
        setInputsDisabled(false);
        await chrome.storage.sync.set({ protectionEnabled: true });

        sendMessage("toggleProtection", { enabled: true });
      } else {
        statusLabel.textContent = "Proteksi: OFF";
        setInputsDisabled(true);
        await chrome.storage.sync.set({ protectionEnabled: false });

        sendMessage("toggleProtection", { enabled: false });
      }
    } catch (error) {
      console.error("Error saving settings:", error);
    }
  });
});

async function sendMessage(action, data = {}) {
  let [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  await ensureContentScript(tab.id);

  chrome.tabs.sendMessage(tab.id, { action, ...data });
}
