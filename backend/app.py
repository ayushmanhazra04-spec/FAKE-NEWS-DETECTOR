import os
import time
import requests
from flask import Flask, request, jsonify
from flask_cors import CORS
from transformers import pipeline
from dotenv import load_dotenv

# Optional URL scraping
try:
    from newspaper import Article, Config as NpConfig
    NEWSPAPER_AVAILABLE = True
except ImportError:
    NEWSPAPER_AVAILABLE = False
    print("newspaper3k not installed - URL scraping disabled")

load_dotenv()
app = Flask(__name__)
CORS(app)

class UltraGuardAPI:
    def __init__(self, api_key):
        print("Booting AI + Fact-Check API Sync...")
        self.api_key = api_key
        self.ai_brain = pipeline(
            "text-classification",
            model="winterForestStump/Roberta-fake-news-detector",
            device=-1,
            truncation=True,
            max_length=512
        )
        if NEWSPAPER_AVAILABLE:
            self.np_config = NpConfig()
            self.np_config.browser_user_agent = "Mozilla/5.0"
            self.np_config.request_timeout = 15
        print("AI model loaded!")

    def check_fact_api(self, query):
        if not self.api_key:
            return None
        url = "https://factchecktools.googleapis.com/v1alpha1/claims:search"
        params = {"query": query[:150], "key": self.api_key, "pageSize": 3}
        try:
            resp = requests.get(url, params=params, timeout=6)
            if resp.status_code == 200:
                return resp.json().get("claims", [])
            return None
        except Exception as e:
            print(f"Fact-Check API error: {e}")
            return None

    def analyze(self, text, source_type="Manual Input"):
        start = time.time()
        ai_res   = self.ai_brain(text[:800])[0]
        is_fake  = ai_res["label"] == "LABEL_0"
        ai_score = ai_res["score"] * 100

        api_results = self.check_fact_api(text[:150])
        verdict  = "FAKE" if is_fake else "REAL"
        api_note = "No previous debunk found in global database."

        if api_results:
            claim     = api_results[0]
            rating    = claim["claimReview"][0]["textualRating"]
            publisher = claim["claimReview"][0]["publisher"]["name"]
            api_note  = f"VERIFIED: {rating} (Source: {publisher})"
            bad = ["false","misleading","fake","incorrect","pants on fire"]
            if any(t in rating.lower() for t in bad):
                verdict = "FAKE"

        return {
            "source":         source_type,
            "verdict":        verdict,
            "ai_confidence":  f"{ai_score:.2f}%",
            "api_check":      api_note,
            "execution_time": f"{time.time() - start:.3f}s"
        }

    def process_url(self, url):
        if not NEWSPAPER_AVAILABLE:
            return {"error": "Install newspaper3k: pip install newspaper3k lxml_html_clean"}
        try:
            article = Article(url, config=self.np_config)
            article.download()
            article.parse()
            content = f"{article.title}. {article.text}"
            if len(content.strip()) < 20:
                return {"error": "Could not extract article text from URL."}
            return self.analyze(content, source_type=f"URL: {article.title[:40]}...")
        except Exception as e:
            return {"error": f"Scraper failed: {str(e)}"}


GOOGLE_API_KEY = os.getenv("GOOGLE_KEY", "ENTER YOUR API KEY")
guard = UltraGuardAPI(GOOGLE_API_KEY)


@app.route("/api/check", methods=["POST"])
def check_news():
    data = request.get_json(silent=True)
    if not data:
        return jsonify({"error": "Invalid JSON"}), 400
    content = data.get("content", "").strip()
    if not content:
        return jsonify({"error": "Content is empty"}), 400
    if len(content) < 5:
        return jsonify({"error": "Content too short"}), 400

    if content.startswith("http://") or content.startswith("https://"):
        result = guard.process_url(content)
    else:
        result = guard.analyze(content)

    if "error" in result:
        return jsonify(result), 422
    return jsonify(result), 200


@app.route("/health", methods=["GET"])
def health():
    return jsonify({
        "status": "online",
        "model": "Roberta-fake-news-detector",
        "url_scraping": NEWSPAPER_AVAILABLE
    }), 200


if __name__ == "__main__":
    print("Starting FakeXpose backend on http://localhost:5000")
    app.run(host="0.0.0.0", port=5000, debug=False)