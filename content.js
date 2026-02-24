let protectionEnabled = false;
let observer = null;
const API_URL = "http://127.0.0.1:8000";
let hiddenCount = 0;

const YOUTUBE_COMMENT_SELECTOR = "ytd-comment-thread-renderer";
const YOUTUBE_TEXT_SELECTOR = "yt-attributed-string#content-text";
const TWITTER_COMMENT_SELECTOR = 'article[data-testid="tweet"]';
const TWITTER_TEXT_SELECTOR = 'div[data-testid="tweetText"]';
const TWITTER_MEDIA_SELECTOR = 'div[data-testid="tweetPhoto"]';

chrome.storage.sync.get(["protectionEnabled"], (result) => {
  protectionEnabled = result.protectionEnabled || false;
  if (protectionEnabled) {
    startProtection();
  }
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "ping") return;

  if (message.action === "toggleProtection") {
    protectionEnabled = message.enabled;

    if (protectionEnabled) {
      startProtection();
    } else {
      stopProtection();
    }
  }
});

function startProtection() {
  console.log(">>> Protection started");
  runHideComment();
}

function checkPlatform() {
  const host = window.location.hostname;

  if (host.includes("youtube.com")) {
    return {
      body: YOUTUBE_COMMENT_SELECTOR,
      text: YOUTUBE_TEXT_SELECTOR,
    };
  } else if (host.includes("twitter.com") || host.includes("x.com")) {
    return {
      body: TWITTER_COMMENT_SELECTOR,
      text: TWITTER_TEXT_SELECTOR,
    };
  }
  return null;
}

function stopProtection() {
  if (observer === null) {
    return;
  }

  observer.disconnect();
  observer = null;

  hiddenCount = 0;
  chrome.storage.local.set({ hiddenCount });

  element = document.querySelectorAll(checkPlatform().body);

  element.forEach((e) => {
    if (e.dataset.original) {
      e.innerHTML = e.dataset.original;
      delete e.dataset.original;
    }
    e.style.display = "";
  });
}

// funciton API

async function predictText(comments) {
  if (comments.length === 0) return;

  let text = comments.map((c) => c.text);

  try {
    const start = performance.now();
    const response = await fetch(API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ texts: text }),
    });

    const result = await response.json();

    const end = performance.now();
    const responseTime = (end - start).toFixed(2);
    console.log(
      `Response Time (Batch of ${comments.length}): ${responseTime} ms`,
    );

    logLatency(Number(responseTime));

    if (result.statusCode === 200 && result.data) {
      console.log("result : ", result);
      result.data.forEach((item, index) => {
        if (item.prediction === 0) {
          if (!comments[index].target.dataset.original) {
            comments[index].target.dataset.original =
              comments[index].target.innerHTML;

            hiddenCount++;
            chrome.storage.local.set({ hiddenCount });
          }

          comments[index].target.querySelector(checkPlatform().text).innerHTML =
            `
            <div style="
              display:flex;
              justify-content:center;
              align-items:center;
              flex-direction: column;
              background:#f8f9fa;
              border:1px solid #ddd;
              border-radius:12px;
              font-size:12px;
              color:#000;
              font-weight:500;
              box-shadow:0 2px 6px rgba(0,0,0,0.05);
            ">
              <p style="text-align:center";>
              Postingan ini disembunyikan oleh</p> 
               <p style="margin:0px 4px;text-align:center;font-weight:bold;">Ekstensi Anti Judi Online</p>
            </div>
          `;
          if (
            window.location.hostname.includes("twitter.com") ||
            window.location.hostname.includes("x.com")
          ) {
            console.log("dapat twitter");

            const mediaElements = comments[index].target.querySelectorAll(
              'div[data-testid="tweetPhoto"], div[data-testid="videoPlayer"], div[data-testid="media"]',
            );

            mediaElements.forEach((el) => {
              el.style.display = "none";
            });
          }
        } else {
          if (comments[index].target.dataset.original) {
            comments[index].target.innerHTML =
              comments[index].target.dataset.original;
            delete comments[index].target.dataset.original;
          }
        }
      });
    }
  } catch (error) {
    console.error("API error:", error);
  }
}

function getFullText(element) {
  let text = "";

  element.childNodes.forEach((node) => {
    if (node.nodeType === 3) {
      text += node.textContent;
    } else if (node.nodeType === 1) {
      if (node.tagName === "IMG" && node.alt) {
        text += node.alt;
      } else {
        text += getFullText(node);
      }
    }
  });

  return text.trim();
}

const BATCH_TIMEOUT = 500;
let batchTimeout = null;
const BATCH_SIZE = 15;
let batchComments = [];

function hideElement(target) {
  const textSelector = checkPlatform().text;
  const textElement = target.querySelector(textSelector);
  if (!textElement) return;

  const text = getFullText(textElement);

  batchComments.push({ target, text });

  if (batchComments.length >= BATCH_SIZE) {
    flushBatch();
  } else {
    if (batchTimeout) clearTimeout(batchTimeout);
    batchTimeout = setTimeout(() => {
      flushBatch();
    }, BATCH_TIMEOUT);
  }
}

function flushBatch() {
  if (batchComments.length === 0) return;
  predictText(batchComments);
  batchComments = [];
  if (batchTimeout) {
    clearTimeout(batchTimeout);
    batchTimeout = null;
  }
}

function selectElement(selector) {
  const commentTag = document.querySelectorAll(selector);
  commentTag.forEach((e) => {
    hideElement(e);
  });
}

function runHideComment() {
  if (!checkPlatform()) return;

  selectElement(checkPlatform().body);
  observeNewElements(checkPlatform().body);
}

//callback observer
function createCallBack(selector) {
  console.log("observer jalan");
  return function callback(mutationsList, observer) {
    mutationsList.forEach((mutation) => {
      mutation.addedNodes.forEach((node) => {
        if (node.nodeType !== 1) return;

        if (node.matches(selector)) {
          hideElement(node);
        }
        node.querySelectorAll(selector).forEach((el) => {
          hideElement(el);
        });
      });
    });
  };
}

// --- Observer untuk komentar baru ---

function observeNewElements(selector) {
  if (observer) observer.disconnect();

  observer = new MutationObserver(createCallBack(selector));

  const targetNode = document.body;

  const config = {
    childList: true,
    subtree: true,
  };

  observer.observe(targetNode, config);
}

// ====== LOG LATENCY UNTUK RISSET ======
let latencyLogs = [];

function logLatency(t) {
  latencyLogs.push(t);

  if (latencyLogs.length >= 50) {
    const avg = latencyLogs.reduce((a, b) => a + b) / latencyLogs.length;
    const min = Math.min(...latencyLogs);
    const max = Math.max(...latencyLogs);

    console.log("Latency Stats (Batch-level):");
    console.log("• Avg:", avg.toFixed(2), "ms");
    console.log("• Min:", min.toFixed(2), "ms");
    console.log("• Max:", max.toFixed(2), "ms");
  }
}
