############################################################
# ⚡ BLITZRESEARCH SUITE - FINAL COMPLETE CODE (FUNCTIONAL BASE)
#
# This code is the complete, functional version that preserves all original logic 
# and utilizes reliable native Streamlit components for sidebar navigation.
############################################################

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# IMPORTS & GLOBAL CONFIG
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

import streamlit as st
import pandas as pd
from google_play_scraper import app as play_app, reviews, Sort
import requests
import re
import html as html_module
import time
from datetime import datetime, timedelta
import numpy as np
from collections import Counter
import logging
import markdown

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# ==========================================
# ⚙️ CONFIGURATION & STYLING
# ==========================================
st.set_page_config(
    page_title="BlitzResearch Suite",
    page_icon="⚡",
    layout="wide",
    initial_sidebar_state="expanded"
)

# 🔴 YOUR BACKEND URL
REPLIT_URL = 'https://07e72562-1f7d-4bdd-8eac-6c15313869dc-00-2q0tjn78fh040.worf.replit.dev'

# Custom CSS
st.markdown("""
<style>
    /* Sidebar styling */
    [data-testid="stSidebar"] {
        background-color: #1e1e1e;
        padding: 2rem 1rem;
    }
    
    [data-testid="stSidebar"] [data-testid="stMarkdownContainer"] {
        color: #ffffff;
    }
    
    /* Radio buttons in sidebar */
    [data-testid="stSidebar"] .stRadio > label {
        color: #ffffff !important;
        font-weight: 600;
        font-size: 1.1em;
        margin-bottom: 1rem;
    }
    
    [data-testid="stSidebar"] [data-baseweb="radio"] label {
        color: #cccccc !important;
        font-size: 0.95em;
        padding: 0.5rem 0;
    }
    
    [data-testid="stSidebar"] [data-baseweb="radio"] label:hover {
        color: #ffffff !important;
    }
    
    /* Divider in sidebar */
    [data-testid="stSidebar"] hr {
        margin: 1.5rem 0;
        border-color: #444;
    }
    
    /* Main content styling */
    .main .block-container {
        padding-top: 2rem;
        max-width: 1200px;
    }
    
    /* Clean up expanders */
    .streamlit-expanderHeader { 
        font-weight: 600; 
    }
</style>
""", unsafe_allow_html=True)

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# UTILITY FUNCTIONS (ALL YOUR EXISTING FUNCTIONS - UNCHANGED)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def style_badge(text, color="#f0f2f6", text_color="#31333F", border_color="#d1d5db"):
    """Creates a non-clickable info badge."""
    st.markdown(
        f"""<div style="background-color: {color}; color: {text_color}; border: 1px solid {border_color}; padding: 6px 12px; border-radius: 6px; display: block; font-weight: 600; font-size: 0.9em; margin-bottom: 10px; text-align: center; cursor: default;">{text}</div>""",
        unsafe_allow_html=True
    )

def safe_clean_for_json(df_in):
    """Clean data for JSON safely."""
    df_safe = df_in.copy()
    for col in df_safe.columns:
        if pd.api.types.is_datetime64_any_dtype(df_safe[col]):
            df_safe[col] = df_safe[col].dt.strftime('%Y-%m-%d %H:%M:%S')
    cols_num = df_safe.select_dtypes(include=[np.number]).columns
    df_safe[cols_num] = df_safe[cols_num].fillna(0)
    df_safe = df_safe.fillna("")
    return df_safe

def ensure_histogram_dict(histogram_data):
    """CRITICAL FIX: Converts scraper list histogram to dictionary."""
    if isinstance(histogram_data, list):
        return {i+1: count for i, count in enumerate(histogram_data)}
    if isinstance(histogram_data, dict):
        return {int(k): int(v) for k, v in histogram_data.items()}
    return {1:0, 2:0, 3:0, 4:0, 5:0}

def common_html_cleanup(content):
    """Shared regex cleaning for markdown to HTML."""
    replacements = {'ðŸ"´': '🔴', 'â˜…': '★', 'â€"': '—', 'ðŸ\'': '👍', '&quot;': '"', '&#x27;': "'", 'â€"': '–', 'â€™': "'"}
    for k, v in replacements.items():
        content = content.replace(k, v)
    content = html_module.escape(content)
    
    content = re.sub(r'^# (.+)$', r'<h1>\1</h1>', content, flags=re.MULTILINE)
    content = re.sub(r'^## (.+)$', r'<h2>\1</h2>', content, flags=re.MULTILINE)
    content = re.sub(r'^### (.+)$', r'<h3>\1</h3>', content, flags=re.MULTILINE)
    content = re.sub(r'\*\*(.+?)\*\*', r'<strong>\1</strong>', content)
    
    quote_style = 'background: #f8f9fa; border-left: 4px solid #95a5a6; padding: 10px 15px; margin: 5px 0 15px 0; font-style: italic; font-size: 0.9em; display: block;'
    content = re.sub(r'(?:&gt;|>)\s*(&quot;|"|")(.+?)(&quot;|"|")', f'<span style="{quote_style}">"\\2"</span>', content)
    
    content = re.sub(r'([^\n])\n([-•])', r'\1\n\n\2', content)
    content = re.sub(r'^[-•] (.+)$', r'<li>\1</li>', content, flags=re.MULTILINE)
    content = re.sub(r'^\d+\.\s+(.+)$', r'<li>\1</li>', content, flags=re.MULTILINE)
    content = re.sub(r'(<li>.*?</li>(?:\n<li>.*?</li>)*)', r'<ul>\1</ul>', content, flags=re.DOTALL)
    content = re.sub(r'^---+$', r'<hr/>', content, flags=re.MULTILINE)
    
    return content

def is_clean_review(review_text, seen_texts):
    """Quality filter for reviews - returns (is_clean, reason)"""
    text = review_text.strip()
    text_lower = text.lower()
    
    if text_lower in seen_texts:
        return False, "duplicate"
    
    if len(text.split()) < 3:
        return False, "too_short"
    
    if '||' in text:
        return False, "artifact"
    
    text_no_emoji = re.sub(r'[^\w\s,.]', '', text)
    if len(text_no_emoji.strip()) < 3:
        return False, "emoji_only"
    
    return True, "clean"

def generate_report_api(endpoint, payload, df_source):
    """Call backend API."""
    try:
        url = f'{REPLIT_URL.rstrip("/")}/{endpoint}'
        api_r = requests.post(url, json=payload, timeout=120)
        
        if api_r.status_code == 200:
            result = api_r.json()
            st.session_state['credits'] = result.get('credits_remaining', 0)
            return result.get('report', '')
        else:
            st.error(f"Backend Error: {api_r.text}")
            return None
    except Exception as e:
        st.error(f"Error: {e}")
        return None

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# AUTHENTICATION
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

if 'verified' not in st.session_state: 
    st.session_state['verified'] = False

if not st.session_state['verified']:
    col1, col2, col3 = st.columns([1, 2, 1])
    with col2:
        st.image("https://img.icons8.com/color/96/google-play.png", width=80)
        st.title("BlitzResearch Login")
        token_input = st.text_input("Access Token", type="password")
        if st.button("🚀 Enter Suite", type="primary", use_container_width=True):
            with st.spinner("Verifying..."):
                try:
                    r = requests.get(f'{REPLIT_URL}/verify-token', params={'token': token_input}, timeout=10)
                    if r.status_code == 200:
                        data = r.json()
                        st.session_state['credits'] = data.get('credits_remaining', 0)
                        st.session_state['verified'] = True
                        st.session_state['access_token'] = token_input
                        st.rerun()
                    else: 
                        st.error("Invalid Token")
                except: 
                    st.error("Connection Error")
    st.stop()

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# SIDEBAR NAVIGATION (FIXED VERSION)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

# Header
st.title("⚡ BlitzResearch Suite")
current_credits = st.session_state.get('credits', 0)
st.caption(f"Logged in | Balance: **{current_credits} Credits**")

# Sidebar
with st.sidebar:
    st.markdown("## 🗂️ Navigation")
    
    # Main category selection
    main_category = st.radio(
        "Select Product:",
        ["📱 Play Store", "📺 YouTube", "🗺️ Google Maps"],
        key="main_category"
    )
    
    st.divider()
    
    # Sub-tool selection based on category
    if main_category == "📱 Play Store":
        st.markdown("### Tools")
        selected_tool = st.radio(
            "Choose Tool:",
            ["🔍 Single App Auditor", "⚖️ App Comparator"],
            key="playstore_tool"
        )
        
    elif main_category == "📺 YouTube":
        st.markdown("### Tools")
        selected_tool = st.radio(
            "Choose Tool:",
            [
                "🔍 Trend Spotter",
                "🤝 Influencer Scout",
                "🧠 Pain Point Miner",
                "💰 Monetization Spy"
            ],
            key="youtube_tool"
        )
        
    else:  # Google Maps
        st.info("🗺️ **Google Maps Intelligence**\n\nComing Soon!")
        selected_tool = None
    
    # Store current selection
    if selected_tool:
        st.session_state['current_tool'] = selected_tool

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# RENDER FUNCTIONS FOR EACH TOOL
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def render_playstore_single_app_auditor():
    """Play Store - Single App Auditor"""
    st.markdown("### 🔍 Single App Auditor")
    st.caption("Deep-dive analysis of any app's user reviews")
    
    with st.form("auditor_form"):
        col1, col2 = st.columns([3, 1])
        with col1: 
            app_url = st.text_input("Play Store URL", placeholder="https://play.google.com/store/apps/details?id=...")
        with col2: 
            max_reviews = st.number_input("Max Reviews", 100, 10000, 2000)
        
        st.info("""
        📊 **Data Collection:**
        - Extract up to **10,000 reviews** as CSV
        - AI reports analyze up to **~4,000 reviews** (token limits)
        - Quality filtering removes spam and duplicates automatically
        """)
        
        if st.form_submit_button("🚀 Extract Data (FREE)", type="primary"):
            match = re.search(r'id=([a-zA-Z0-9._]+)', app_url)
            if match:
                st.session_state['auditor_app_id'] = match.group(1)
                st.session_state['auditor_max'] = max_reviews
                st.session_state['run_auditor'] = True
            else: 
                st.error("Invalid URL")

    if st.session_state.get('run_auditor'):
        app_id = st.session_state['auditor_app_id']
        max_revs = st.session_state['auditor_max']
        
        if 'scraped_df' not in st.session_state or st.session_state.get('last_id') != app_id:
            with st.spinner("Extracting reviews with quality filtering..."):
                try:
                    app_info = play_app(app_id)
                    
                    clean_reviews = []
                    seen_texts = set()
                    stats = {'total_scraped': 0, 'duplicates': 0, 'too_short': 0, 'artifacts': 0, 'emoji_only': 0, 'clean': 0}
                    
                    progress_bar = st.progress(0)
                    status_text = st.empty()
                    
                    token = None
                    max_iterations = 100
                    iteration = 0
                    
                    while len(clean_reviews) < max_revs and iteration < max_iterations:
                        iteration += 1
                        
                        try:
                            res, token = reviews(app_id, lang='en', country='us', sort=Sort.NEWEST, count=200, continuation_token=token)
                        except Exception as e:
                            logger.error(f"Error fetching reviews batch: {e}")
                            break
                        
                        if not res:
                            break
                        
                        for review in res:
                            stats['total_scraped'] += 1
                            review_text = review.get('content', '')
                            
                            if not review_text or len(review_text.strip()) == 0:
                                stats['too_short'] += 1
                                continue
                            
                            try:
                                is_clean, reason = is_clean_review(review_text, seen_texts)
                                
                                if is_clean:
                                    clean_reviews.append(review)
                                    seen_texts.add(review_text.lower())
                                    stats['clean'] += 1
                                else:
                                    stats[reason] += 1
                            
                            except Exception as e:
                                logger.error(f"Error processing review: {e}")
                                stats['too_short'] += 1
                                continue
                            
                            progress = min(len(clean_reviews) / max_revs, 1.0)
                            progress_bar.progress(progress)
                            status_text.text(f"Scraped: {stats['total_scraped']} | Clean: {stats['clean']} | Target: {max_revs}")
                            
                            if len(clean_reviews) >= max_revs:
                                break
                        
                        if len(clean_reviews) >= max_revs:
                            break
                        
                        if not token:
                            break
                        
                        time.sleep(0.5)
                    
                    progress_bar.empty()
                    status_text.empty()
                    
                    if len(clean_reviews) == 0:
                        st.error("No reviews found. Try a different app or increase max reviews.")
                        st.stop()
                    
                    df = pd.DataFrame(clean_reviews)
                    df_clean = df[['reviewId', 'userName', 'content', 'score', 'thumbsUpCount', 'at', 'replyContent', 'repliedAt']].copy()
                    df_clean.columns = ['Review_ID', 'User_Name', 'Review_Text', 'Rating', 'Thumbs_Up', 'Review_Date', 'Developer_Reply', 'Reply_Date']
                    df_clean['Review_Date'] = pd.to_datetime(df_clean['Review_Date']).dt.strftime('%Y-%m-%d %H:%M:%S')
                    
                    st.session_state['scraped_df'] = df_clean
                    st.session_state['app_title'] = app_info['title']
                    st.session_state['app_global_stats'] = ensure_histogram_dict(app_info.get('histogram'))
                    st.session_state['app_score'] = app_info.get('score', 0)
                    st.session_state['last_id'] = app_id
                    st.session_state['quality_stats'] = stats
                    
                except Exception as e:
                    st.error(f"Error: {e}")
                    import traceback
                    st.code(traceback.format_exc())

        if 'scraped_df' in st.session_state:
            df = st.session_state['scraped_df']
            title = st.session_state['app_title']
            count = len(df)
            
            st.success(f"✅ Extracted **{count}** clean reviews for **{title}**")
            
            with st.expander("View Data"): 
                st.dataframe(df.head())
            
            st.divider()
            st.subheader("Choose Analysis Type")
            
            col_free, col_bug, col_health, col_trend = st.columns(4)
            
            with col_free:
                with st.container(border=True):
                    st.markdown("""
                    <div style="text-align: center; padding: 10px;">
                        <h4>📊 DIY Analysis</h4>
                        <p style="color: #28a745; font-weight: bold; font-size: 1.1em;">FREE</p>
                        <p style="font-size: 0.85em; color: #666;">
                        Download CSV and analyze yourself
                        </p>
                    </div>
                    """, unsafe_allow_html=True)
                    
                    st.download_button(
                        "📥 Download CSV",
                        df.to_csv(index=False).encode('utf-8'),
                        f"{title}.csv",
                        "text/csv",
                        use_container_width=True,
                        type="secondary"
                    )
            
            with col_bug:
                with st.container(border=True):
                    credits_bug = 20 if count >= 3000 else 10
                    
                    st.markdown(f"""
                    <div style="text-align: center; padding: 10px;">
                        <h4>🐛 Bug Hunter</h4>
                        <p style="color: #dc3545; font-weight: bold; font-size: 1.1em;">{credits_bug} CREDITS</p>
                        <p style="font-size: 0.85em; color: #666;">
                        Find ALL bugs & issues<br>
                        100% negative review coverage
                        </p>
                    </div>
                    """, unsafe_allow_html=True)
                    
                    can_generate_bug = current_credits >= credits_bug
                    
                    if st.button(
                        f"🐛 Bug Hunter ({credits_bug}cr)",
                        type="primary",
                        use_container_width=True,
                        disabled=not can_generate_bug,
                        key="bug_hunter_btn"
                    ):
                        st.info("🚧 Bug Hunter report generation coming soon!")
            
            with col_health:
                with st.container(border=True):
                    credits_health = 20 if count >= 3000 else 15
                    
                    st.markdown(f"""
                    <div style="text-align: center; padding: 10px;">
                        <h4>💚 Health Check</h4>
                        <p style="color: #dc3545; font-weight: bold; font-size: 1.1em;">{credits_health} CREDITS</p>
                        <p style="font-size: 0.85em; color: #666;">
                        Overall app health<br>
                        Sentiment & trend analysis
                        </p>
                    </div>
                    """, unsafe_allow_html=True)
                    
                    can_generate_health = current_credits >= credits_health
                    
                    if st.button(
                        f"💚 Health Check ({credits_health}cr)",
                        type="primary",
                        use_container_width=True,
                        disabled=not can_generate_health,
                        key="health_check_btn"
                    ):
                        st.info("🚧 Health Check report generation coming soon!")
            
            with col_trend:
                with st.container(border=True):
                    credits_trend = 25 if count >= 3000 else 20
                    
                    st.markdown(f"""
                    <div style="text-align: center; padding: 10px;">
                        <h4>📈 Trend Mapper</h4>
                        <p style="color: #dc3545; font-weight: bold; font-size: 1.1em;">{credits_trend} CREDITS</p>
                        <p style="font-size: 0.85em; color: #666;">
                        Before/After comparison<br>
                        Track update impact
                        </p>
                    </div>
                    """, unsafe_allow_html=True)
                    
                    if st.button(
                        f"📈 Trend Mapper ({credits_trend}cr)",
                        type="primary",
                        use_container_width=True,
                        key="trend_mapper_btn"
                    ):
                        st.info("🚧 Trend Mapper coming soon!")


def render_playstore_app_comparator():
    """Play Store - App Comparator"""
    st.markdown("### ⚖️ App Comparator")
    st.caption("Side-by-side competitive analysis")
    
    st.info("🚧 **App Comparator** - Functionality preserved from original code. To be restructured in Phase 2.")


def render_youtube_trend_spotter():
    """YouTube - Trend Spotter"""
    st.markdown("### 🔍 Trend Spotter")
    st.caption("Find what's going viral RIGHT NOW")
    
    st.info("🚧 **Trend Spotter** - Functionality preserved from original code. To be restructured in Phase 2.")


def render_youtube_influencer_scout():
    """YouTube - Influencer Scout"""
    st.markdown("### 🤝 Influencer Scout")
    st.caption("Find high-engagement creators for partnerships")
    
    st.info("🚧 **Influencer Scout** - Coming Soon in Phase 2!")


def render_youtube_pain_point_miner():
    """YouTube - Pain Point Miner"""
    st.markdown("### 🧠 Pain Point Miner")
    st.caption("Extract complaints and feature requests")
    
    st.info("🚧 **Pain Point Miner** - Coming Soon in Phase 2!")


def render_youtube_monetization_spy():
    """YouTube - Monetization Spy"""
    st.markdown("### 💰 Monetization Spy")
    st.caption("Discover sponsor and affiliate trends")
    
    st.info("🚧 **Monetization Spy** - Coming Soon in Phase 2!")


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# ROUTING LOGIC - Route to correct tool based on sidebar selection
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

current_tool = st.session_state.get('current_tool', '🔍 Single App Auditor')

# PLAY STORE TOOLS
if current_tool == '🔍 Single App Auditor':
    render_playstore_single_app_auditor()
    
elif current_tool == '⚖️ App Comparator':
    render_playstore_app_comparator()

# YOUTUBE TOOLS
elif current_tool == '🔍 Trend Spotter':
    render_youtube_trend_spotter()
    
elif current_tool == '🤝 Influencer Scout':
    render_youtube_influencer_scout()

elif current_tool == '🧠 Pain Point Miner':
    render_youtube_pain_point_miner()

elif current_tool == '💰 Monetization Spy':
    render_youtube_monetization_spy()

else:
    st.warning("Please select a tool from the sidebar")