// ===== CONFIG =====
const API_BASE = "http://localhost:5000";

// ===== STATE =====
let scanHistory = [];
let activeTab = "text"; // "text" | "url"

// ===== DOM =====
const inputScreen    = document.getElementById("inputScreen");
const resultsScreen  = document.getElementById("resultsScreen");
const newsInput      = document.getElementById("newsInput");
const urlInput       = document.getElementById("urlInput");
const scanButton     = document.getElementById("scanButton");
const scanText       = document.getElementById("scanText");
const scanIcon       = document.getElementById("scanIcon");
const charCount      = document.getElementById("charCount");
const errorBox       = document.getElementById("errorBox");
const errorText      = document.getElementById("errorText");
const loadingOverlay = document.getElementById("loadingOverlay");
const loadingStage   = document.getElementById("loadingStage");
const historySidebar = document.getElementById("historySidebar");
const textTab        = document.getElementById("textTab");
const urlTab         = document.getElementById("urlTab");

// Result elements
const statusBadge         = document.getElementById("statusBadge");
const statusIconContainer = document.getElementById("statusIconContainer");
const statusIconMain      = document.getElementById("statusIconMain");
const statusTextMain      = document.getElementById("statusTextMain");
const statusDescription   = document.getElementById("statusDescription");
const confidencePercent   = document.getElementById("confidencePercent");
const confidenceBar       = document.getElementById("confidenceBar");
const credibilityLevel    = document.getElementById("credibilityLevel");
const biasLevel           = document.getElementById("biasLevel");
const redFlags            = document.getElementById("redFlags");
const detailSource        = document.getElementById("detailSource");
const detailAiConf        = document.getElementById("detailAiConf");
const detailApiCheck      = document.getElementById("detailApiCheck");
const detailTime          = document.getElementById("detailTime");
const detailVerdict       = document.getElementById("detailVerdict");

// ===== HEALTH CHECK =====
async function checkHealth() {
    const dot  = document.getElementById("healthDot");
    const text = document.getElementById("healthText");
    try {
        const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
            const data = await res.json();
            dot.className  = "w-2 h-2 bg-green-400 rounded-full animate-pulse-slow";
            text.className = "text-green-400 text-xs font-semibold";
            text.textContent = "Backend Online";
        } else {
            throw new Error("not ok");
        }
    } catch {
        dot.className  = "w-2 h-2 bg-red-400 rounded-full";
        text.className = "text-red-400 text-xs font-semibold";
        text.textContent = "Backend Offline";
    }
}
checkHealth();

// ===== CHAR COUNT =====
newsInput.addEventListener("input", () => charCount.textContent = newsInput.value.length);
urlInput.addEventListener("input",  () => charCount.textContent = urlInput.value.length);

// ===== TABS =====
textTab.addEventListener("click", () => switchTab("text"));
urlTab.addEventListener("click",  () => switchTab("url"));

function switchTab(tab) {
    activeTab = tab;
    if (tab === "text") {
        textTab.className = "flex-1 flex items-center justify-center space-x-2 py-3 rounded-lg tab-active";
        urlTab.className  = "flex-1 flex items-center justify-center space-x-2 py-3 rounded-lg text-gray-400 hover:text-white transition-all";
        newsInput.classList.remove("hidden");
        urlInput.classList.add("hidden");
        urlInput.value = "";
        charCount.textContent = newsInput.value.length;
    } else {
        urlTab.className  = "flex-1 flex items-center justify-center space-x-2 py-3 rounded-lg tab-active";
        textTab.className = "flex-1 flex items-center justify-center space-x-2 py-3 rounded-lg text-gray-400 hover:text-white transition-all";
        urlInput.classList.remove("hidden");
        newsInput.classList.add("hidden");
        newsInput.value = "";
        charCount.textContent = urlInput.value.length;
    }
    hideError();
}

// ===== ERROR =====
function showError(msg) {
    errorText.textContent = msg;
    errorBox.classList.remove("hidden");
}
function hideError() {
    errorBox.classList.add("hidden");
}

// ===== LOADING =====
const loadingMessages = [
    "Running AI model...",
    "Checking fact databases...",
    "Computing confidence score...",
    "Finalizing verdict..."
];
let loadingInterval;

function showLoading() {
    loadingOverlay.classList.remove("hidden");
    loadingOverlay.classList.add("flex");
    let i = 0;
    loadingStage.textContent = loadingMessages[0];
    loadingInterval = setInterval(() => {
        i = Math.min(i + 1, loadingMessages.length - 1);
        loadingStage.textContent = loadingMessages[i];
    }, 1400);
}

function hideLoading() {
    clearInterval(loadingInterval);
    loadingOverlay.classList.add("hidden");
    loadingOverlay.classList.remove("flex");
}

// ===== SCAN =====
scanButton.addEventListener("click", async () => {
    hideError();

    const content = (activeTab === "text" ? newsInput.value : urlInput.value).trim();

    if (!content) {
        showError("Please enter some text or a URL to analyze.");
        return;
    }
    if (activeTab === "text" && content.length < 20) {
        showError("Please enter at least 20 characters for a reliable analysis.");
        return;
    }
    if (activeTab === "url" && !content.startsWith("http")) {
        showError("Please enter a valid URL starting with http:// or https://");
        return;
    }

    scanButton.disabled = true;
    showLoading();

    try {
        const response = await fetch(`${API_BASE}/api/check`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ content }),
            signal: AbortSignal.timeout(30000) // 30s timeout for URL scraping
        });

        const data = await response.json();
        hideLoading();

        if (!response.ok || data.error) {
            showError(data.error || "Server returned an error. Is the backend running?");
            return;
        }

        // Save to history
        const isFake = data.verdict.includes("FAKE");
        scanHistory.unshift({
            text: content,
            type: isFake ? "FAKE" : "REAL",
            time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
            result: data
        });
        updateHistoryUI();
        showResultsScreen(data, isFake, content);

    } catch (err) {
        hideLoading();
        if (err.name === "TimeoutError") {
            showError("Request timed out. The backend may be slow or offline.");
        } else if (err.message.includes("fetch")) {
            showError("Cannot connect to backend at " + API_BASE + ". Make sure app.py is running.");
        } else {
            showError("An unexpected error occurred: " + err.message);
        }
    } finally {
        scanButton.disabled = false;
    }
});

// ===== SHOW RESULTS =====
function showResultsScreen(data, isFake, inputContent) {
    inputScreen.classList.add("hidden");
    resultsScreen.classList.remove("hidden");
    resultsScreen.querySelectorAll(".fade-in").forEach(el => {
        el.style.animation = "none";
        el.offsetHeight; // reflow
        el.style.animation = "";
    });

    const resultCard = resultsScreen.querySelector(".result-card");

    // Parse confidence from string like "92.34%"
    const rawConf = parseFloat(data.ai_confidence) || 0;

    if (isFake) {
        statusTextMain.textContent = "FAKE";
        statusTextMain.className = "text-6xl font-extrabold tracking-tighter mb-1 hero-title text-red-400";
        statusBadge.textContent = "⚠ FAKE NEWS";
        statusBadge.className = "border border-red-500/60 text-red-400 rounded-full px-4 py-1 text-xs font-bold uppercase tracking-wider bg-red-900/20";
        statusDescription.textContent = "This content appears misleading or false.";

        statusIconMain.className = "fas fa-times text-red-400 text-3xl";
        statusIconContainer.className = "w-20 h-20 rounded-2xl flex items-center justify-center border bg-red-500/10 border-red-500/60";

        credibilityLevel.textContent = "Low";
        credibilityLevel.className = "text-2xl font-bold mb-1 text-red-400";
        biasLevel.textContent = "High";
        biasLevel.className = "text-2xl font-bold mb-1 text-orange-400";
        redFlags.textContent = "Detected";
        redFlags.className = "text-2xl font-bold mb-1 text-yellow-400";

        resultCard.className = resultCard.className.replace("result-card-real", "") + " result-card result-card-fake";
        animateConfidenceBar(rawConf, "fake");
    } else {
        statusTextMain.textContent = "REAL";
        statusTextMain.className = "text-6xl font-extrabold tracking-tighter mb-1 hero-title text-green-400";
        statusBadge.textContent = "✓ CREDIBLE";
        statusBadge.className = "border border-green-500/60 text-green-400 rounded-full px-4 py-1 text-xs font-bold uppercase tracking-wider bg-green-900/20";
        statusDescription.textContent = "This content appears credible and trustworthy.";

        statusIconMain.className = "fas fa-check text-green-400 text-3xl";
        statusIconContainer.className = "w-20 h-20 rounded-2xl flex items-center justify-center border bg-green-500/10 border-green-500/60";

        credibilityLevel.textContent = "High";
        credibilityLevel.className = "text-2xl font-bold mb-1 text-green-400";
        biasLevel.textContent = "Low";
        biasLevel.className = "text-2xl font-bold mb-1 text-blue-400";
        redFlags.textContent = "None";
        redFlags.className = "text-2xl font-bold mb-1 text-gray-400";

        resultCard.className = resultCard.className.replace("result-card-fake", "") + " result-card result-card-real";
        animateConfidenceBar(rawConf, "real");
    }

    // Detail rows
    detailSource.textContent    = data.source        || "Manual Input";
    detailAiConf.textContent    = data.ai_confidence  || "—";
    detailApiCheck.textContent  = data.api_check      || "—";
    detailTime.textContent      = data.execution_time || "—";
    detailVerdict.textContent   = data.verdict        || "—";
}

// ===== CONFIDENCE BAR =====
function animateConfidenceBar(target, type) {
    confidenceBar.style.width = "0%";
    confidencePercent.textContent = "0%";

    const gradient = type === "fake"
        ? "linear-gradient(90deg, #b91c1c, #ef4444)"
        : "linear-gradient(90deg, #059669, #10b981)";

    confidenceBar.style.background = gradient;
    confidencePercent.className = type === "fake"
        ? "text-3xl font-bold text-red-400"
        : "text-3xl font-bold text-green-400";

    setTimeout(() => {
        confidenceBar.style.width = target + "%";
        confidencePercent.textContent = target.toFixed(1) + "%";
    }, 250);
}

// ===== HISTORY =====
function updateHistoryUI() {
    if (scanHistory.length === 0) return;

    let html = `<div class="glass-card rounded-3xl p-5 h-full shadow-2xl flex flex-col">
        <h3 class="font-bold text-sm text-gray-300 mb-4 flex items-center space-x-2">
            <i class="fas fa-history text-cyan-400 text-xs"></i>
            <span>Recent Scans</span>
        </h3>
        <div class="space-y-2 overflow-y-auto flex-1">`;

    scanHistory.slice(0, 8).forEach((item, index) => {
        const isFake = item.type === "FAKE";
        const icon   = isFake
            ? `<i class="fas fa-times text-red-400 text-xs"></i>`
            : `<i class="fas fa-check text-green-400 text-xs"></i>`;
        const preview = item.text.startsWith("http")
            ? "🔗 " + item.text.substring(0, 35) + "..."
            : item.text.substring(0, 45) + (item.text.length > 45 ? "..." : "");

        html += `<div data-index="${index}"
            class="history-item bg-slate-800/40 border border-white/5 p-3 rounded-xl">
            <div class="flex justify-between items-start gap-2">
                <p class="text-gray-300 text-xs leading-snug flex-1">${preview}</p>
                ${icon}
            </div>
            <div class="flex justify-between mt-1">
                <span class="text-xs font-bold ${isFake ? 'text-red-400' : 'text-green-400'}">${item.type}</span>
                <span class="text-xs text-gray-600">${item.time}</span>
            </div>
        </div>`;
    });

    html += `</div></div>`;
    historySidebar.innerHTML = html;
    historySidebar.className = "rounded-3xl lg:h-auto h-auto";

    document.querySelectorAll(".history-item").forEach(el => {
        el.addEventListener("click", () => {
            const item = scanHistory[Number(el.dataset.index)];
            if (!item || !item.result) return;
            const isFake = item.type === "FAKE";
            showResultsScreen(item.result, isFake, item.text);
        });
    });
}

// ===== NAV =====
function showInputScreen() {
    resultsScreen.classList.add("hidden");
    inputScreen.classList.remove("hidden");
}