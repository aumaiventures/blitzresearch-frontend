from flask import Flask, request, jsonify
from flask_cors import CORS
from supabase import create_client
import secrets
import smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
import openai
import os
import re
import logging
from datetime import datetime
from googleapiclient.discovery import build
from googleapiclient.errors import HttpError
from google_play_scraper import app as play_app, reviews, Sort
import time
import re
from collections import defaultdict, Counter
import json

app = Flask(__name__)
CORS(app, 
     origins=["*"],
     methods=["GET", "POST", "OPTIONS"],
     allow_headers=["Content-Type", "Authorization", "X-Requested-With"],
     supports_credentials=True)


def parse_json_robust(text):
    """Parse JSON with fallbacks for markdown and other formats"""
    
    # Try direct parse
    try:
        return json.loads(text)
    except:
        pass
    
    # Strip markdown code blocks
    text = text.strip()
    if text.startswith('```'):
        # Remove ```json or ``` at start
        text = re.sub(r'^```(?:json)?\s*', '', text)
        # Remove ``` at end
        text = re.sub(r'\s*```$', '', text)
        text = text.strip()
    
    # Try again
    try:
        return json.loads(text)
    except:
        pass
    
    # Try to extract JSON from text
    json_match = re.search(r'\{.*\}', text, re.DOTALL)
    if json_match:
        try:
            return json.loads(json_match.group(0))
        except:
            pass
    
    # Give up
    raise ValueError("Could not parse JSON from response")


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# CATEGORY CONFIGURATION - The Brain of the System
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

CATEGORIES = {
    'FOOD_TRAVEL': {
        'persona': 'Food Critic',
        'breakout_label': 'Hidden Gem Spot',
        'cluster_label': 'Cravings & Flavors',
        'sentiment_label': 'Taste & Value Check',
        'extraction_goals': """Extract from video titles:
            - Specific Dish Names (e.g., "Mutton Keema", "Biryani", "Ramen")
            - Restaurant Names (e.g., "Bastian", "Kayani Bakery")
            - Cuisine Types (e.g., "Nepali", "Persian", "Italian")
            - Location Names (e.g., "Bandra", "Colaba", "Tokyo")
            - Chef/Celebrity Names if mentioned

            Return only items mentioned in 2+ videos.
            Focus on SPECIFIC terms, not generic words like "food" or "restaurant"."""
    },

    'TECH_SAAS': {
        'persona': 'Tech Analyst',
        'breakout_label': 'Early Adopter Signal',
        'cluster_label': 'Use Cases & Utility',
        'sentiment_label': 'Hype vs Reality',
        'extraction_goals': """Extract from video titles:
            - Software/Tool Names (e.g., "ChatGPT", "Notion", "Cursor", "Claude")
            - Feature Names (e.g., "Vector Database", "API Access", "Auto-completion")
            - Pricing Models (e.g., "Free Tier", "Pro Plan", "$20/month")
            - Use Cases (e.g., "Automation", "Productivity", "Coding Assistant")
            - Competitor Mentions (e.g., "Alternative to", "vs", "replacement for")

            Return only items mentioned in 2+ videos.
            Focus on technical terms and product names."""
    },

    'PHYSICAL_GOODS': {
        'persona': 'E-commerce Scout',
        'breakout_label': 'Viral Product Alert',
        'cluster_label': 'Aesthetics & Features',
        'sentiment_label': 'Quality Check',
        'extraction_goals': """Extract from video titles:
            - Specific Product Models (e.g., "ASUS TUF", "Lenovo LOQ", "RTX 3050", "iPhone 15")
            - Brand Names (e.g., "Apple", "Sony", "ASUS")
            - Issues/Problems/Controversies (e.g., "Too loud", "Repair cost", "Overheating", "Bad screen")
            - Price Tiers (e.g., "Budget", "Under $1000", "Cheap", "Premium")
            - Use Cases (e.g., "Thin", "Portable", "Gaming", "Student")
            - Quality Indicators (e.g., "Best", "Worst", "Cheapest")
            - Negative Sentiment (e.g., "Why I NEVER", "Was I WRONG", "Don't buy")

            Return only items mentioned in 2+ videos.
            CRITICAL: Look for PROBLEMS/ISSUES and CONTROVERSIES - these are valuable themes!
            Focus on specific brand+model combinations (e.g., "ASUS TUF" not just "ASUS")."""
    },

    'MEDIA_ENTERTAINMENT': {
        'persona': 'Pop Culture Critic',
        'breakout_label': 'Sleeper Hit',
        'cluster_label': 'Genres & Formats',
        'sentiment_label': 'Fan Reaction',
        'extraction_goals': """Extract from video titles:
            - Movie/Show/Game Titles (e.g., "Elden Ring", "Stranger Things", "Oppenheimer")
            - Character Names (e.g., "Link", "Walter White", "Iron Man")
            - Creator Names (e.g., "Christopher Nolan", "Miyazaki", "Taylor Swift")
            - Genre Markers (e.g., "Horror", "RPG", "Comedy", "K-Drama")
            - Platform Names (e.g., "Netflix", "PlayStation", "Spotify")

            Return only items mentioned in 2+ videos.
            Focus on titles, names, and genres."""
    },

    'EDUCATION_HOWTO': {
        'persona': 'Curriculum Designer',
        'breakout_label': 'Viral Method',
        'cluster_label': 'Skills & Techniques',
        'sentiment_label': 'Learning Curve Check',
        'extraction_goals': """Extract from video titles:
            - Skill Names (e.g., "Python", "Japanese", "Guitar", "Drawing")
            - Method Names (e.g., "Pomodoro", "Immersion", "Spaced Repetition")
            - Tool Names (e.g., "Anki", "Duolingo", "Obsidian", "Blender")
            - Level Indicators (e.g., "Beginner", "Advanced", "Zero to Hero")
            - Time Commitments (e.g., "30 Days", "1 Hour Daily", "Crash Course")

            Return only items mentioned in 2+ videos.
            Focus on learning methods and skill names."""
    },

    'GENERAL': {
        'persona': 'Viral Content Analyst',
        'breakout_label': 'Top Outlier',
        'cluster_label': 'Core Themes',
        'sentiment_label': 'Audience Reaction',
        'extraction_goals': """Extract from video titles:
            - Key Proper Nouns (brands, people, places, products)
            - Recurring Phrases or Terms
            - Common Topics or Subjects
            - Quality Descriptors

            Return only items mentioned in 2+ videos."""
    }
}

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# UNIVERSAL PATTERN EXTRACTION (Format, not Content)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def extract_universal_patterns(title):
    """Extract format patterns that work across ALL categories"""
    patterns = {
        'prices': [],
        'rankings': False,
        'comparisons': False,
        'timeframes': []
    }

    # Prices / Currency (universal across all niches)
    price_regex = r'[$£€₹¥]\s*\d+(?:,\d+)?(?:\.\d{2})?'
    patterns['prices'] = re.findall(price_regex, title)

    # Rankings / Lists (Top X, Best X, #X)
    ranking_regex = r'(?:Top|Best|#)\s*\d+|Ranked\s*#?\d+|Top-Rated'
    if re.search(ranking_regex, title, re.IGNORECASE):
        patterns['rankings'] = True

    # Comparisons (X vs Y, compared to)
    comparison_regex = r'\bvs\.?\b|versus|compared\s+to|alternative\s+to'
    if re.search(comparison_regex, title, re.IGNORECASE):
        patterns['comparisons'] = True

    # Time markers (24 Hours, 100 Days, Overnight)
    time_regex = r'\d+\s*(?:Hours?|Days?|Weeks?|Months?|Years?)|Overnight|24/?7|Quick|Fast'
    time_matches = re.findall(time_regex, title, re.IGNORECASE)
    patterns['timeframes'] = time_matches

    return patterns

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# INTENT DETECTION (Router)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def detect_intent(topic):
    """Detect user intent category using AI - returns category key"""
    try:
        response = openai.chat.completions.create(
            model="gpt-4o-mini",
            temperature=0,
            messages=[{
                "role": "user",
                "content": f"""Classify this YouTube search topic into ONE category.

Topic: "{topic}"

Categories:
- FOOD_TRAVEL: Food, restaurants, recipes, travel destinations, hotels, cafes, cuisines
- TECH_SAAS: Software, apps, coding, AI, productivity tools, SaaS, APIs, tech products
- PHYSICAL_GOODS: Electronics, gadgets, fashion, clothing, accessories, gear, hardware
- MEDIA_ENTERTAINMENT: Movies, TV shows, games, music, celebrities, sports, true crime
- EDUCATION_HOWTO: Tutorials, courses, learning, how-to guides, skills, languages
- GENERAL: Everything else, or if truly unclear

Return ONLY the category key (e.g., "FOOD_TRAVEL"), nothing else.
If genuinely unsure, return "GENERAL"."""
            }]
        )

        detected = response.choices[0].message.content.strip()

        # Validate it's a real category
        if detected not in CATEGORIES:
            logger.warning(f"Invalid category detected: {detected}, defaulting to GENERAL")
            return 'GENERAL'

        logger.info(f"✅ Intent detected: {topic} → {detected}")
        return detected

    except Exception as e:
        logger.error(f"Intent detection failed: {e}, defaulting to GENERAL")
        return 'GENERAL'

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# CONTEXT-AWARE ENTITY EXTRACTION (AI-powered)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def extract_context_entities(titles, category_config, topic):
    """IMPROVED: Use word frequency + AI validation, EXCLUDE generic search terms"""
    
    extraction_instruction = category_config['extraction_goals']
    
    # Build exclusion list from search topic
    exclude_words = set(topic.lower().split())
    # Add common generic words
    exclude_words.update(['street', 'food', 'trending', 'viral', 'new', 'latest', 'best', 'top'])
    
    logger.info(f"🚫 Excluding generic terms: {exclude_words}")
    
    # STEP 1: Extract 2-3 word phrases using frequency analysis
    phrases_2word = []
    phrases_3word = []
    
    for title in titles:
        # Clean and tokenize
        words = re.findall(r'\b[A-Za-z]+\b', title.lower())
        
        # Extract 2-word phrases
        for i in range(len(words) - 1):
            phrase = ' '.join(words[i:i+2])
            # Skip if phrase contains excluded words
            if len(phrase) > 4 and not any(excluded in phrase for excluded in exclude_words):
                phrases_2word.append(phrase)
        
        # Extract 3-word phrases
        for i in range(len(words) - 2):
            phrase = ' '.join(words[i:i+3])
            # Skip if phrase contains excluded words
            if len(phrase) > 6 and not any(excluded in phrase for excluded in exclude_words):
                phrases_3word.append(phrase)
    
    # Count frequency
    freq_2word = Counter(phrases_2word)
    freq_3word = Counter(phrases_3word)
    
    # Get phrases appearing 2+ times
    frequent_2word = [phrase for phrase, count in freq_2word.items() if count >= 2]
    frequent_3word = [phrase for phrase, count in freq_3word.items() if count >= 2]
    
    # Combine and sort by frequency
    all_frequent = []
    for phrase, count in freq_3word.most_common(15):
        if count >= 2:
            all_frequent.append({'phrase': phrase, 'count': count, 'length': 3})
    for phrase, count in freq_2word.most_common(15):
        if count >= 2:
            all_frequent.append({'phrase': phrase, 'count': count, 'length': 2})
    
    # Sort by count descending
    all_frequent.sort(key=lambda x: x['count'], reverse=True)
    
    logger.info(f"📊 Frequency analysis found {len(all_frequent)} repeated phrases (after exclusions)")
    
    # STEP 2: Use AI to validate and categorize the frequent phrases
    if not all_frequent:
        logger.warning("No frequent phrases found after exclusions")
        frequent_phrases_text = "No repeated specific phrases detected"
    else:
        frequent_phrases_text = '\n'.join([f"- \"{item['phrase']}\" ({item['count']}x)" for item in all_frequent[:20]])
    
    exclude_words_sample = ', '.join(list(exclude_words)[:5])
    exclude_words_all = ', '.join(exclude_words)
    
    try:
        response = openai.chat.completions.create(
            model="gpt-4o-mini",
            temperature=0.2,
            messages=[{
                "role": "user",
                "content": f"""{extraction_instruction}

Video Titles:
{chr(10).join([f"{i+1}. {t}" for i, t in enumerate(titles[:20])])}

Repeated Phrases Found (excluding generic terms):
{frequent_phrases_text}

CRITICAL RULES:
1. Extract SPECIFIC entities (dish names, brand names, specific issues)
2. DO NOT extract generic terms like: {exclude_words_all}
3. Prioritize phrases that appear 2+ times
4. If you see "bihari samosa" (3x) - extract it as "Bihari Samosa"
5. If you see "vada pav" (2x) - extract it as "Vada Pav"
6. Focus on PROPER NOUNS and SPECIFIC DISHES

Return ONLY valid JSON:
{{
  "entities": [
    {{"name": "Bihari Samosa", "type": "dish", "count": 3}},
    {{"name": "Vada Pav", "type": "dish", "count": 2}},
    {{"name": "Egg Omelette", "type": "dish", "count": 3}}
  ]
}}

Rules:
- Include EXACT phrases from "Repeated Phrases Found" if they're specific entities
- Only include items appearing in 2+ titles
- Extract 5-20 most significant entities
- Be SPECIFIC, not generic (e.g., "Bihari Samosa" not "samosa")
- SKIP any terms from the exclusion list: {exclude_words_sample}"""
            }]
        )

        result = parse_json_robust(response.choices[0].message.content)
        entities = result.get('entities', [])
        
        # ADDITIONAL FILTER: Remove any entities that are just the search terms
        entities = [e for e in entities if e['name'].lower() not in exclude_words]
        
        logger.info(f"✅ AI validated {len(entities)} specific entities (generic terms excluded)")
        return entities

    except Exception as e:
        logger.error(f"Context entity extraction failed: {e}")
        
        # FALLBACK: Return frequent phrases as entities (after exclusion)
        if all_frequent:
            logger.info("Using frequency-based fallback")
            return [
                {
                    'name': item['phrase'].title(),
                    'type': 'phrase',
                    'count': item['count']
                }
                for item in all_frequent[:10]
            ]
        
        return []

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# THEME DEDUPLICATION
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def deduplicate_themes(themes):
    """Remove duplicate/similar themes based on key elements overlap"""
    if len(themes) <= 1:
        return themes
    
    unique_themes = []
    seen_elements = set()
    
    for theme in themes:
        key_elements = theme.get('key_elements', [])
        theme_name = theme.get('name', '').lower()
        
        # Extract significant words from theme name (ignore common words)
        common_words = {'the', 'a', 'an', 'of', 'in', 'for', 'and', 'or', 'vs', 'by', 'on', 'to', 'is', 'with'}
        name_words = set(word.lower() for word in theme_name.replace('-', ' ').split() if word.lower() not in common_words and len(word) > 2)
        
        # Create a signature from key elements
        element_sig = frozenset(str(e).lower() for e in key_elements[:3]) if key_elements else frozenset()
        
        # Check for overlap with existing themes
        is_duplicate = False
        for seen_sig, seen_words in seen_elements:
            # If 60%+ key elements overlap, it's a duplicate
            if element_sig and seen_sig:
                overlap = len(element_sig & seen_sig) / max(1, min(len(element_sig), len(seen_sig)))
                if overlap >= 0.6:
                    is_duplicate = True
                    break
            
            # If 50%+ name words overlap, it's a duplicate
            if name_words and seen_words:
                word_overlap = len(name_words & seen_words) / max(1, min(len(name_words), len(seen_words)))
                if word_overlap >= 0.5:
                    is_duplicate = True
                    break
        
        if not is_duplicate:
            unique_themes.append(theme)
            seen_elements.add((element_sig, frozenset(name_words)))
    
    logger.info(f"🔄 Theme dedup: {len(themes)} -> {len(unique_themes)} unique themes")
    return unique_themes

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# PATTERN-BASED CLUSTERING
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def cluster_videos_by_patterns(videos_with_entities, context_entities, category):
    """Cluster videos by universal patterns + context entities"""
    clusters = defaultdict(list)

    # Create entity lookup for fast checking
    entity_names = [e['name'].lower() for e in context_entities]

    for video in videos_with_entities:
        universal = video['universal_patterns']
        title_lower = video['title'].lower()

        # Universal pattern clusters (work for all categories)
        if universal['prices']:
            clusters['price_value'].append(video)

        if universal['rankings']:
            clusters['best_of'].append(video)

        if universal['comparisons']:
            clusters['comparison'].append(video)

        if universal['timeframes']:
            clusters['time_based'].append(video)

        # Context-based clusters (category-specific)
        # Check if video mentions any extracted entities
        video_entities = []
        for entity in context_entities:
            if entity['name'].lower() in title_lower:
                video_entities.append(entity)

        if video_entities:
            # Group by entity type
            entity_types = list(set([e['type'] for e in video_entities]))
            for etype in entity_types:
                clusters[f"entity_{etype}"].append(video)

    return clusters

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# THEME GENERATION (Category-Aware)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def generate_themes_from_clusters(clusters, context_entities, category_config, topic):
    """Generate rich themes using category persona"""

    themes = []
    persona = category_config['persona']

    for cluster_name, videos in clusters.items():
        if len(videos) < 2:  # Skip small clusters
            continue

        # Determine theme name based on cluster type
        if cluster_name == 'price_value':
            theme_name = f"💰 Price Shock Value"
            pattern = "Videos leading with surprising price points or value propositions"
        elif cluster_name == 'best_of':
            theme_name = f"🏆 {category_config['cluster_label']} Rankings"
            pattern = "Videos making definitive quality claims or rankings"
        elif cluster_name == 'comparison':
            theme_name = f"⚖️ Head-to-Head Comparisons"
            pattern = "Videos directly comparing options or alternatives"
        elif cluster_name == 'time_based':
            theme_name = f"⏱️ Time-Bound Challenges"
            pattern = "Videos with specific timeframe commitments or urgency"
        elif cluster_name.startswith('entity_'):
            entity_type = cluster_name.replace('entity_', '').title()
            theme_name = f"🎯 {entity_type}-Focused Content"
            pattern = f"Videos centered around specific {entity_type}s"
        else:
            theme_name = cluster_name.replace('_', ' ').title()
            pattern = "Content cluster detected"

        # Get examples
        examples = [v['title'][:65] + '...' for v in videos[:3]]

        # Get relevant entities for this cluster
        cluster_entities = []
        for video in videos[:5]:
            title_lower = video['title'].lower()
            for entity in context_entities:
                if entity['name'].lower() in title_lower and entity['name'] not in cluster_entities:
                    cluster_entities.append(entity['name'])

        cluster_entities = cluster_entities[:5]

        # AI generates insights for this theme
        try:
            insights_response = openai.chat.completions.create(
                model="gpt-4o-mini",
                temperature=0.7,
                messages=[{
                    "role": "system",
                    "content": f"You are a {persona} analyzing YouTube content about '{topic}'."
                },
                {
                    "role": "user",
                    "content": f"""Analyze this content pattern:

Theme: {theme_name}
Pattern: {pattern}
Video Count: {len(videos)}
Examples:
{chr(10).join([f"- {ex}" for ex in examples])}

Key Elements: {', '.join(cluster_entities) if cluster_entities else 'Various'}

Provide concise insights:
1. why_it_works: One sentence explaining virality factor (psychology/trend)
2. for_creators: Specific actionable tip (e.g., "Lead with price in first 3 words")
3. for_businesses: Marketing opportunity or partnership angle
4. saturation: LOW/MEDIUM/HIGH based on {len(videos)} videos

Return JSON: {{
  "why_it_works": "...",
  "for_creators": "...",
  "for_businesses": "...",
  "saturation": "..."
}}"""
                }],
                max_tokens=400
            )

            insights = json.loads(insights_response.choices[0].message.content)
        except Exception as e:
            logger.error(f"Theme insights generation failed: {e}")
            insights = {
                'why_it_works': 'Pattern identified in viral content',
                'for_creators': 'Study top performers in this category',
                'for_businesses': 'Consider this angle for partnerships',
                'saturation': 'MEDIUM'
            }

        themes.append({
            'name': theme_name,
            'pattern': pattern,
            'video_count': len(videos),
            'examples': examples,
            'key_elements': cluster_entities,
            'why_it_works': insights.get('why_it_works', ''),
            'for_creators': insights.get('for_creators', ''),
            'for_businesses': insights.get('for_businesses', ''),
            'saturation': insights.get('saturation', 'MEDIUM')
        })

    # Sort by video count
    themes.sort(key=lambda x: x['video_count'], reverse=True)
    return themes

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# BREAKOUT DETECTION
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def detect_breakouts(viral_videos, category_config):
    """Find micro-influencer breakout opportunities"""
    breakouts = []
    breakout_label = category_config['breakout_label']

    for video in viral_videos:
        # Micro-influencer: <1K subs with >50x viral score
        if video['subscribers'] < 1000 and video['viral_score'] > 50:
            breakouts.append({
                'channel': video['channel'],
                'subscribers': video['subscribers'],
                'views': video['views'],
                'viral_score': video['viral_score'],
                'video_title': video['title'],
                'url': video['url'],
                'opportunity': f"{breakout_label}: Channel with only {video['subscribers']} subs got {video['views']:,} views ({video['viral_score']:.0f}x viral score)"
            })

    breakouts.sort(key=lambda x: x['viral_score'], reverse=True)
    return breakouts[:5]

# Configuration
SUPABASE_URL = os.environ.get('SUPABASE_URL', '')
SUPABASE_KEY = os.environ.get('SUPABASE_KEY', '')
GMAIL_ADDRESS = os.environ.get('GMAIL_ADDRESS', '')
GMAIL_APP_PASSWORD = os.environ.get('GMAIL_APP_PASSWORD', '')
OPENAI_API_KEY = os.environ.get('OPENAI_API_KEY', '')

COLAB_YOUTUBE = os.environ.get('COLAB_YOUTUBE', 'PENDING')
COLAB_REDDIT = os.environ.get('COLAB_REDDIT', 'PENDING')
COLAB_PLAYSTORE = os.environ.get('COLAB_PLAYSTORE', 'PENDING')

REQUIRED_SECRETS = ['SUPABASE_URL', 'SUPABASE_KEY', 'GMAIL_ADDRESS', 'GMAIL_APP_PASSWORD', 'OPENAI_API_KEY']
missing = [s for s in REQUIRED_SECRETS if not os.environ.get(s)]

if missing:
    print(f"⚠️  Missing secrets: {', '.join(missing)}")

try:
    supabase = create_client(SUPABASE_URL, SUPABASE_KEY)
    openai.api_key = OPENAI_API_KEY
except Exception as e:
    print(f"⚠️  Service initialization failed: {e}")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

rate_limit_store = {}

def check_rate_limit(identifier, max_calls=10, window_seconds=60):
    now = datetime.now()
    if identifier not in rate_limit_store:
        rate_limit_store[identifier] = []
    rate_limit_store[identifier] = [t for t in rate_limit_store[identifier] if (now - t).total_seconds() < window_seconds]
    if len(rate_limit_store[identifier]) >= max_calls: return False
    rate_limit_store[identifier].append(now)
    return True

def validate_email(email):
    if not email or len(email) > 254: return False
    pattern = r'^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$'
    return re.match(pattern, email) is not None

def validate_token(token):
    if not token: return False
    if not token.startswith('yt_'): return False
    if len(token) < 10 or len(token) > 100: return False
    pattern = r'^yt_[A-Za-z0-9_-]+$'
    return re.match(pattern, token) is not None

def send_email(to_email, subject, body):
    try:
        if not validate_email(to_email): return False
        msg = MIMEMultipart()
        msg['From'] = GMAIL_ADDRESS
        msg['To'] = to_email
        msg['Subject'] = subject
        msg.attach(MIMEText(body, 'plain'))
        server = smtplib.SMTP('smtp.gmail.com', 587)
        server.starttls()
        server.login(GMAIL_ADDRESS, GMAIL_APP_PASSWORD)
        server.send_message(msg)
        server.quit()
        return True
    except Exception as e:
        logger.error(f"❌ Email failed to {to_email}: {e}")
        return False

def extract_entities(title):
    """Extract structured entities from video title using regex and rules"""
    title_lower = title.lower()
    entities = {
        'celebrities': [],
        'prices': [],
        'superlatives': [],
        'dishes': [],
        'locations': [],
        'time_markers': []
    }

    # Extract celebrity names
    for celeb in CELEBRITY_NAMES:
        if celeb in title_lower:
            entities['celebrities'].append(celeb.title())

    # Extract price mentions (₹X, Rs X, X rupees)
    price_patterns = [
        r'₹\s*(\d+(?:,\d+)?)',
        r'rs\.?\s*(\d+(?:,\d+)?)',
        r'(\d+)\s*rupees?'
    ]
    for pattern in price_patterns:
        matches = re.findall(pattern, title_lower)
        for match in matches:
            entities['prices'].append(f"₹{match}")

    # Extract superlatives
    for sup in SUPERLATIVES:
        if sup in title_lower:
            entities['superlatives'].append(sup)

    # Extract location markers
    location_keywords = ['mumbai', 'bandra', 'thane', 'andheri', 'juhu', 'colaba', 'worli', 'powai', 'marine drive']
    for loc in location_keywords:
        if loc in title_lower:
            entities['locations'].append(loc.title())

    # Extract time/heritage markers
    heritage_patterns = [
        r'since\s+(\d{4})',
        r'(\d+)\s*years?\s*old',
        r'established\s+(\d{4})'
    ]
    for pattern in heritage_patterns:
        matches = re.findall(pattern, title_lower)
        if matches:
            entities['time_markers'].append(matches[0])

    return entities

def extract_dishes_with_ai(titles_batch):
    """Use AI to extract dish/cuisine names from titles"""
    try:
        response = openai.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{
                "role": "user",
                "content": f"""Extract SPECIFIC food items, dishes, or cuisines from these video titles.

Titles:
{chr(10).join([f"{i+1}. {t}" for i, t in enumerate(titles_batch)])}

Rules:
- Extract specific dishes (e.g., "Mutton Keema", "Biryani", "Seafood Boil")
- Extract cuisines (e.g., "Nepali", "Persian", "Chinese")
- Ignore generic words (food, restaurant, cafe)
- Return ONLY the specific items

Return JSON: {{
  "dishes": [
    {{"title_index": 1, "item": "Mutton Keema", "category": "dish"}},
    {{"title_index": 2, "item": "Biryani", "category": "dish"}}
  ]
}}"""
            }],
            temperature=0.3,
            max_tokens=800
        )

        import json
        result = parse_json_robust(response.choices[0].message.content)
        return result.get('dishes', [])
    except Exception as e:
        logger.error(f"Dish extraction failed: {e}")
        return []

def cluster_by_patterns(videos_with_entities):
    """Cluster videos by extracted patterns"""
    clusters = defaultdict(list)

    for video in videos_with_entities:
        entities = video['entities']

        # Celebrity cluster
        if entities['celebrities']:
            clusters['celebrity_restaurants'].append(video)

        # Price shock cluster
        if entities['prices']:
            clusters['price_value'].append(video)

        # Heritage cluster
        if entities['time_markers']:
            clusters['heritage_iconic'].append(video)

        # Superlative cluster
        if any(sup in ['best', 'top', 'must try'] for sup in entities['superlatives']):
            clusters['best_of'].append(video)

        # Hidden gem cluster
        if any(sup in ['hidden gem', 'secret'] for sup in entities['superlatives']):
            clusters['hidden_gems'].append(video)

        # Specific dish cluster (from AI extraction)
        if entities['dishes']:
            clusters['signature_dishes'].append(video)

    return clusters

def generate_theme_from_cluster(cluster_name, videos, topic):
    """Generate rich theme description from cluster"""

    theme_templates = {
        'celebrity_restaurants': {
            'name': 'Celebrity Restaurant Reviews',
            'icon': '⭐',
            'pattern': 'Videos featuring celebrity-owned or celebrity-associated dining spots'
        },
        'price_value': {
            'name': 'Price Shock Value Hooks',
            'icon': '💰',
            'pattern': 'Videos leading with surprising price points or value propositions'
        },
        'heritage_iconic': {
            'name': 'Heritage & Iconic Establishments',
            'icon': '🏛️',
            'pattern': 'Videos highlighting long-standing, historic dining institutions'
        },
        'signature_dishes': {
            'name': 'Signature Dish Spotlights',
            'icon': '🍽️',
            'pattern': 'Videos focused on specific menu items rather than general reviews'
        },
        'hidden_gems': {
            'name': 'Hidden Gem Discovery',
            'icon': '💎',
            'pattern': 'Videos uncovering lesser-known spots with unique offerings'
        },
        'best_of': {
            'name': 'Best-of Compilations',
            'icon': '🏆',
            'pattern': 'Videos making definitive claims about quality or rankings'
        }
    }

    template = theme_templates.get(cluster_name, {
        'name': cluster_name.replace('_', ' ').title(),
        'icon': '📍',
        'pattern': 'Content cluster detected'
    })

    # Extract examples
    examples = []
    entities_found = []

    for video in videos[:3]:
        examples.append(video['title'][:60] + '...')

        # Collect unique entities
        if cluster_name == 'celebrity_restaurants':
            entities_found.extend(video['entities']['celebrities'])
        elif cluster_name == 'price_value':
            entities_found.extend(video['entities']['prices'])
        elif cluster_name == 'signature_dishes':
            entities_found.extend([d['item'] for d in video['entities']['dishes']])

    entities_found = list(set(entities_found))[:5]

    # AI generates "why it works" + actionable insights
    try:
        response = openai.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{
                "role": "user",
                "content": f"""Analyze this content theme for "{topic}":

Theme: {template['name']}
Pattern: {template['pattern']}
Video Count: {len(videos)}
Examples:
{chr(10).join([f"- {ex}" for ex in examples])}

Key Elements: {', '.join(entities_found) if entities_found else 'Various'}

Provide:
1. why_it_works: One sentence explaining the psychology/virality factor
2. for_creators: Specific actionable tip (e.g., "Lead with celebrity name in first 3 words")
3. for_businesses: Partnership or marketing opportunity
4. saturation_level: LOW/MEDIUM/HIGH based on video count

Return JSON: {{
  "why_it_works": "...",
  "for_creators": "...",
  "for_businesses": "...",
  "saturation_level": "..."
}}"""
            }],
            temperature=0.7,
            max_tokens=500
        )

        import json
        insights = parse_json_robust(response.choices[0].message.content)
    except Exception as e:
        logger.error(f"Insights generation failed: {e}")
        insights = {
            'why_it_works': 'Pattern detected in viral content',
            'for_creators': 'Study top performers in this category',
            'for_businesses': 'Consider this angle for content partnerships',
            'saturation_level': 'MEDIUM'
        }

    return {
        'name': f"{template['icon']} {template['name']}",
        'pattern': template['pattern'],
        'video_count': len(videos),
        'examples': examples,
        'key_elements': entities_found,
        'why_it_works': insights['why_it_works'],
        'for_creators': insights['for_creators'],
        'for_businesses': insights['for_businesses'],
        'saturation_level': insights['saturation_level']
    }

def detect_breakout_opportunities(viral_videos):
    """Find micro-influencer breakout signals"""
    breakouts = []

    for video in viral_videos:
        # Micro-influencer = <1K subs with >50x viral score
        if video['subscribers'] < 1000 and video['viral_score'] > 50:
            breakouts.append({
                'channel': video['channel'],
                'subscribers': video['subscribers'],
                'views': video['views'],
                'viral_score': video['viral_score'],
                'video_title': video['title'],
                'url': video['url'],
                'opportunity': f"Channel with only {video['subscribers']} subs got {video['views']:,} views ({video['viral_score']:.0f}x viral score)"
            })

    # Sort by viral score
    breakouts.sort(key=lambda x: x['viral_score'], reverse=True)

    return breakouts[:5]  # Top 5 breakouts

# --- ROUTES ---

@app.route('/')
def home():
    return jsonify({'status': 'running', 'service': 'Research System Backend'}), 200

@app.route('/verify-token', methods=['GET'])
def verify_token_route():
    try:
        token = request.args.get('token', '')
        if not validate_token(token): return jsonify({'valid': False, 'error': 'Invalid format'}), 401
        result = supabase.table('users').select('*').eq('access_token', token).execute()
        if len(result.data) == 0: return jsonify({'valid': False, 'error': 'Token not found'}), 401
        user = result.data[0]
        return jsonify({'valid': True, 'credits_remaining': user['credits_remaining']}), 200
    except Exception as e: return jsonify({'error': str(e)}), 500

# ✅ PLAY STORE EXTRACT - Scrape reviews with quality filtering
@app.route('/playstore-extract', methods=['POST', 'OPTIONS'])
def playstore_extract():
    if request.method == 'OPTIONS':
        return ('', 204)
    
    try:
        data = request.json
        token = data.get('token')
        app_url = data.get('app_url')
        max_reviews = data.get('max_reviews', 2000)
        
        if not token:
            return jsonify({'error': 'Token required'}), 400
        if not app_url:
            return jsonify({'error': 'app_url required'}), 400
        
        # Auth Check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]
        
        # Extract App ID from URL
        match = re.search(r'id=([a-zA-Z0-9._]+)', app_url)
        if not match:
            return jsonify({'error': 'Invalid Play Store URL'}), 400
        app_id = match.group(1)
        
        logger.info(f"Extracting reviews for {app_id} - max: {max_reviews} - user: {user['email']}")
        
        # Get App Info
        try:
            app_info = play_app(app_id)
        except Exception as e:
            logger.error(f"Error fetching app info: {e}")
            return jsonify({'error': f'Could not fetch app info: {str(e)}'}), 400
        
        # Quality filter function
        def is_clean_review(review_text, seen_texts):
            text = review_text.strip()
            text_lower = text.lower()
            
            if text_lower in seen_texts:
                return False, "duplicates"
            
            if len(text.split()) < 3:
                return False, "too_short"
            
            if '||' in text:
                return False, "artifacts"
            
            text_no_emoji = re.sub(r'[^\w\s,.]', '', text)
            if len(text_no_emoji.strip()) < 3:
                return False, "emoji_only"
            
            return True, "clean"
        
        # Scrape Reviews with Quality Filtering
        clean_reviews = []
        seen_texts = set()
        stats = {
            'total_scraped': 0,
            'duplicates': 0,
            'too_short': 0,
            'artifacts': 0,
            'emoji_only': 0,
            'clean': 0
        }
        
        continuation_token = None
        max_iterations = 100
        iteration = 0
        
        while len(clean_reviews) < max_reviews and iteration < max_iterations:
            iteration += 1
            
            try:
                res, continuation_token = reviews(
                    app_id,
                    lang='en',
                    country='us',
                    sort=Sort.NEWEST,
                    count=200,
                    continuation_token=continuation_token
                )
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
                
                is_clean, reason = is_clean_review(review_text, seen_texts)
                
                if is_clean:
                    review_date = review.get('at')
                    if review_date:
                        date_str = review_date.strftime('%Y-%m-%d %H:%M:%S')
                    else:
                        date_str = ''
                    
                    clean_reviews.append({
                        'Review_Text': review_text,
                        'User_Name': review.get('userName', 'Anonymous'),
                        'Rating': review.get('score', 0),
                        'Thumbs_Up': review.get('thumbsUpCount', 0),
                        'Review_Date': date_str
                    })
                    seen_texts.add(review_text.lower())
                    stats['clean'] += 1
                else:
                    stats[reason] += 1
                
                if len(clean_reviews) >= max_reviews:
                    break
            
            if len(clean_reviews) >= max_reviews:
                break
            
            if not continuation_token:
                break
            
            time.sleep(0.5)  # Rate limiting
        
        # Calculate Rating Distributions
        global_histogram = app_info.get('histogram', [])
        global_stats = {str(i+1): count for i, count in enumerate(global_histogram)}
        
        sample_stats = {'1': 0, '2': 0, '3': 0, '4': 0, '5': 0}
        for review in clean_reviews:
            rating = str(review['Rating'])
            if rating in sample_stats:
                sample_stats[rating] += 1
        
        # Calculate Quality Score
        if stats['total_scraped'] > 0:
            quality_score = int((stats['clean'] / stats['total_scraped']) * 100)
        else:
            quality_score = 0
        
        logger.info(f"✅ Extracted {len(clean_reviews)} clean reviews from {stats['total_scraped']} total for {app_info.get('title', app_id)}")
        
        return jsonify({
            'reviews': clean_reviews,
            'app_title': app_info.get('title', app_id),
            'global_stats': global_stats,
            'sample_stats': sample_stats,
            'total_scraped': stats['total_scraped'],
            'clean_reviews': len(clean_reviews),
            'duplicates': stats['duplicates'],
            'quality_score': quality_score
        })
        
    except Exception as e:
        logger.error(f"Playstore Extract Error: {e}")
        return jsonify({'error': str(e)}), 500

# ✅ ROUTE 1: SINGLE APP AUDITOR - ENHANCED VERSION
@app.route('/generate-report', methods=['POST'])
@app.route('/playstore-single', methods=['POST'])
def generate_report():
    try:
        data = request.json
        token = data.get('token')
        if not token: return jsonify({'error': 'Token required'}), 400

        # Auth Check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data: return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]

        # Extract data
        app_name = data.get('app_name', 'App')
        total_reviews = data.get('total_reviews', 0)
        analysis_mode = data.get('analysis_mode', 'bug_hunter')  # 'bug_hunter' or 'health_check'

        # CRITICAL: Get BOTH global and sample distributions
        global_rating_dist = data.get('global_rating_distribution', {})
        sample_rating_dist = data.get('sample_rating_distribution', {})

        # Convert to int keys if needed
        if isinstance(global_rating_dist, dict):
            global_rating_dist = {int(k): int(v) for k, v in global_rating_dist.items()}
        if isinstance(sample_rating_dist, dict):
            sample_rating_dist = {int(k): int(v) for k, v in sample_rating_dist.items()}

        # Calculate totals and averages
        global_total = sum(global_rating_dist.values()) if global_rating_dist else 0
        sample_total = sum(sample_rating_dist.values()) if sample_rating_dist else total_reviews

        global_avg = (sum(star * count for star, count in global_rating_dist.items()) / global_total) if global_total > 0 else 0
        sample_avg = (sum(star * count for star, count in sample_rating_dist.items()) / sample_total) if sample_total > 0 else 0

        # ============================================
        # BUG HUNTER SAMPLING STRATEGY
        # ============================================

        # Get reviews by type
        negative_reviews = data.get('one_star_reviews', [])
        mixed_reviews = data.get('mixed_reviews', [])
        positive_reviews = data.get('five_star_reviews', [])

        # Determine credits needed
        if total_reviews < 3000:
            credits_needed = 10
        else:
            credits_needed = 20

        # Check credits
        if user['credits_remaining'] < credits_needed:
            return jsonify({
                'error': 'Insufficient credits',
                'credits_needed': credits_needed
            }), 402

        # BUG HUNTER STRATEGY:
        # - ALL negative (up to 2,000 cap for token safety)
        # - ALL mixed (up to 500 cap)
        # - TOP 500 positive (by thumbs_up)

        MAX_NEGATIVE = 2000  # Keep at 2K
        MAX_MIXED = 500      # Keep at 500
        MAX_POSITIVE = 1000  # Increase to 1K (was 500)

        # Take ALL negative (capped at 2K for safety)
        neg_to_analyze = negative_reviews[:MAX_NEGATIVE]

        # Take ALL mixed (capped at 500)
        mix_to_analyze = mixed_reviews[:MAX_MIXED]

        # Take TOP positive by helpfulness
        pos_sorted = sorted(
            positive_reviews,
            key=lambda x: x.get('Thumbs_Up', 0),
            reverse=True
        )
        pos_to_analyze = pos_sorted[:MAX_POSITIVE]

        total_analyzed = len(neg_to_analyze) + len(mix_to_analyze) + len(pos_to_analyze)

        logger.info(f"""
{analysis_mode.upper()} Analysis for {user['email']}:
- Mode: {analysis_mode}
- Total reviews collected: {total_reviews}
- Negative analyzed: {len(neg_to_analyze)} (ALL)
- Mixed analyzed: {len(mix_to_analyze)} (ALL)
- Positive analyzed: {len(pos_to_analyze)} (sampled by helpfulness)
- Total sent to AI: {total_analyzed}
- Credits: {credits_needed}
""")

        # Format rating distributions
        def format_dist(dist, total):
            if not dist or total == 0: return "No data"
            lines = []
            for star in [5, 4, 3, 2, 1]:
                count = dist.get(star, 0)
                pct = (count / total * 100) if total > 0 else 0
                lines.append(f"{star}★: {count:,} ({pct:.1f}%)")
            return "\n".join(lines)

        global_dist_text = format_dist(global_rating_dist, global_total)
        sample_dist_text = format_dist(sample_rating_dist, sample_total)

        # Format reviews for AI (NO LIMITS - use actual counts)
        def fmt_revs(revs):
            """Format reviews - NO hardcoded limits"""
            formatted = []
            for r in revs:
                text = r.get('Review_Text', '').strip()
                user_name = r.get('User_Name', 'Anonymous')
                thumbs = r.get('Thumbs_Up', 0)
                date = str(r.get('Review_Date', ''))[:10]
                formatted.append(f'"{text}" — {user_name}, {date} (👍 {thumbs})')
            return "\n".join(formatted)

        # Format ALL selected reviews
        one_star_samples = fmt_revs(neg_to_analyze)
        mixed_samples = fmt_revs(mix_to_analyze)
        five_star_samples = fmt_revs(pos_to_analyze)

        # Build prompt based on analysis mode
        data_section = f"""━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DATA PROVIDED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

APP: {app_name}

ANALYSIS STRATEGY:
- Total reviews collected: {total_reviews:,}
- Negative reviews analyzed: {len(neg_to_analyze):,}
- Mixed reviews analyzed: {len(mix_to_analyze):,}
- Positive reviews analyzed: {len(pos_to_analyze):,}

ALL-TIME STATISTICS:
Total Reviews: {global_total:,}
Average Rating: {global_avg:.2f}★
Distribution:
{global_dist_text}

RECENT SAMPLE:
Total Reviews: {sample_total}
Average Rating: {sample_avg:.2f}★
Distribution:
{sample_dist_text}

NEGATIVE REVIEWS (1-2★):
{one_star_samples}

MIXED REVIEWS (3★):
{mixed_samples}

POSITIVE REVIEWS (4-5★):
{five_star_samples}
"""

        if analysis_mode == 'health_check':
            # HEALTH CHECK PROMPT - Balanced app health analysis
            prompt = f"""You are an APP HEALTH ANALYST providing a balanced view of app performance.

Your mission: Analyze app health across ALL dimensions - technical quality, user satisfaction, momentum, and sentiment trends.

{data_section}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
YOUR TASK
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Generate a comprehensive APP HEALTH CHECK REPORT:

# {app_name.upper()} - APP HEALTH CHECK

## EXECUTIVE SUMMARY

**Overall Health Score:** X/10

[Write 2-3 paragraphs providing a BALANCED assessment of the app's overall health - cover both strengths and weaknesses]

**Health Status:** 🟢 HEALTHY / 🟡 NEEDS ATTENTION / 🔴 CRITICAL

**Key Takeaways:**
- [Positive insight with data]
- [Area of concern with data]
- [Momentum indicator - improving/stable/declining]

---

## RATING DISTRIBUTION ANALYSIS

### All-Time Performance
Total: {global_total:,} reviews
Average: {global_avg:.2f}★
[Display the distribution data]

### Recent Sample Performance
Total: {sample_total} reviews
Average: {sample_avg:.2f}★
[Display the distribution data]

### Trend Analysis
[Compare recent vs all-time ratings - is the app improving, stable, or declining?]
[Calculate: Recent avg vs All-time avg - what does this indicate?]

---

## STRENGTHS - What Users Love

**Top Strengths from Positive Reviews:**

1. **[Strength Name]** - Mentioned in X% of positive reviews
   > "[Exact quote from positive review]" — [User], [Date] (👍 X)
   **Why This Matters:** [Brief explanation of business value]

2. **[Strength Name]** - X mentions
   > "[Quote]"
   **Why This Matters:** [Explanation]

[Continue for 4-6 key strengths]

---

## WEAKNESSES - Areas for Improvement

**Top Issues from Negative Reviews:**

**Issue Distribution:**
```
[Create visual chart using █ blocks]
Issue 1 Name ████████████████░░░░ 25% (X reviews)
Issue 2 Name ███████████░░░░░░░░░ 18% (X reviews)
Issue 3 Name ██████████░░░░░░░░░░ 15% (X reviews)
```

### Issue 1: [Name]
**Frequency:** X% of complaints
**Evidence:**
> "[Quote from review]" — [User] (👍 X)
**Suggested Fix:** [Actionable recommendation]

[Repeat for 4-6 key issues]

---

## SENTIMENT TRENDS

**Momentum Signals:**
- [Analyze if positive sentiment is increasing/decreasing]
- [Look for patterns in recent vs older reviews]
- [Identify any seasonal or update-related patterns]

**Churn Risk Indicators:**
[Identify any warning signs from reviews - users threatening to leave, competitive mentions, etc.]

**Growth Signals:**
[Identify positive momentum - new users praising the app, referral mentions, etc.]

---

## FEATURE REQUESTS

**What Users Are Asking For:**

1. **[Feature Name]** - X mentions
   > "[Quote showing user desire]" (👍 X)

2. **[Feature Name]** - X mentions
   > "[Quote]"

[List 5-7 most requested features]

---

## COMPETITIVE POSITION

[Based on review mentions, how does this app compare to competitors?]
[Any competitive threats or advantages mentioned?]

---

## STRATEGIC RECOMMENDATIONS

**PRESERVE (Keep Doing):**
[What's working that should continue]

**IMPROVE (Fix Soon):**
[What needs attention based on issue frequency]

**EXPLORE (Future Opportunities):**
[Feature requests and growth opportunities]

---

**CRITICAL RULES:**
1. ✅ Provide BALANCED analysis - not just problems
2. ✅ Every claim must have supporting data from reviews
3. ✅ Quote users verbatim with thumbs_up counts
4. ✅ Calculate health score based on rating distribution and sentiment
5. ✅ Identify both strengths AND weaknesses
6. ✅ Analyze momentum - is app improving or declining?
7. ✅ Be SPECIFIC with numbers from actual reviews
8. ✅ Focus on strategic insights, not just bug lists

Generate the comprehensive Health Check report now."""

        else:
            # BUG HUNTER PROMPT - Focused bug tracker style
            prompt = f"""You are a BUG TRACKER. Create a structured bug list, NOT a narrative report.

{data_section}

CRITICAL RULES:
1. ANALYZE ONLY 1-2 star reviews (ignore all positive feedback)
2. Extract EVERY unique bug mentioned
3. Group bugs by severity: CRITICAL / HIGH / MEDIUM
4. For each bug, include:
   - Clear bug title
   - Severity level
   - Frequency (% of reviews)
   - 2-3 actual user quotes with names and dates
   - Business impact (1 sentence)
   - Technical note (if pattern detected)

OUTPUT STRUCTURE:

# {app_name.upper()} - BUG TRACKER REPORT

## QUICK STATS
- Total Bugs Found: [X]
- Critical: [X] | High: [X] | Medium: [X]
- Reviews Analyzed: {len(neg_to_analyze):,} negative + {len(mix_to_analyze):,} mixed

---

## 🔴 CRITICAL BUGS

### BUG-001: [Clear Bug Title]
**Severity:** CRITICAL
**Frequency:** X% of negative reviews (Y mentions)
**Quotes:**
- "[Exact quote]" — [User], [Date] (👍 X)
- "[Exact quote]" — [User], [Date] (👍 X)
**Business Impact:** [One sentence impact]
**Technical Note:** [Pattern or root cause if detectable]

### BUG-002: [Clear Bug Title]
[Same format...]

---

## 🟠 HIGH PRIORITY BUGS

### BUG-XXX: [Clear Bug Title]
[Same format as above...]

---

## 🟡 MEDIUM PRIORITY BUGS

### BUG-XXX: [Clear Bug Title]
[Same format as above...]

---

## ENGINEERING RECOMMENDATIONS

- [ ] [Specific task 1 - reference BUG-XXX]
- [ ] [Specific task 2 - reference BUG-XXX]
- [ ] [Specific task 3 - reference BUG-XXX]
- [ ] [Specific task 4 - reference BUG-XXX]
- [ ] [Specific task 5 - reference BUG-XXX]

---

DO NOT INCLUDE:
- No "Executive Summary" prose
- No "Strengths" section
- No sentiment analysis
- No strategic recommendations
- No rating distribution analysis

TONE: Technical, actionable, bug-tracker style.
Format like a Jira export, not a business report.

Generate the bug tracker report now."""

        # Call OpenAI
        logger.info(f"Generating enhanced report for {user['email']} - {app_name} - {sample_total} reviews")

        response = openai.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.7,
            max_tokens=8000
        )

        report_text = response.choices[0].message.content

        # Deduct credits
        new_credits = user['credits_remaining'] - credits_needed
        supabase.table('users').update({
            'credits_remaining': new_credits,
            'last_active': datetime.utcnow().isoformat()
        }).eq('access_token', token).execute()

        # Log usage
        try:
            supabase.table('usage_log').insert({
                'user_id': user['id'],
                'action': analysis_mode,
                'credits_used': credits_needed,
                'credits_remaining': new_credits,
                'metadata': {
                    'app_name': app_name,
                    'analysis_mode': analysis_mode,
                    'total_reviews': total_reviews,
                    'negative_analyzed': len(neg_to_analyze),
                    'mixed_analyzed': len(mix_to_analyze),
                    'positive_analyzed': len(pos_to_analyze),
                    'total_analyzed': total_analyzed
                }
            }).execute()
        except:
            pass

        logger.info(f"✅ Enhanced report generated: {len(report_text)} chars")

        return jsonify({
            'report': report_text,
            'credits_remaining': new_credits
        })

    except Exception as e:
        logger.error(f"Report Error: {e}")
        return jsonify({'error': str(e)}), 500

# ✅ ROUTE 2: COMPARATOR - FIXED VERSION WITH FEATURE REQUESTS
@app.route('/playstore-compare', methods=['POST'])
def playstore_compare():
    try:
        data = request.json
        token = data.get('token')
        apps = data.get('apps', [])

        # Auth
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data: return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]

        if user['credits_remaining'] < 20: return jsonify({'error': 'Insufficient credits'}), 402

        # Build app sections
        app_sections = []

        for i, app in enumerate(apps, 1):
            name = app.get('name', f'App {i}')

            global_dist = app.get('global_rating_distribution', {})
            sample_dist = app.get('sample_rating_distribution', {})

            if isinstance(global_dist, dict):
                global_dist = {int(k): int(v) for k, v in global_dist.items()}
            if isinstance(sample_dist, dict):
                sample_dist = {int(k): int(v) for k, v in sample_dist.items()}

            global_total = sum(global_dist.values()) if global_dist else 0
            sample_total = sum(sample_dist.values()) if sample_dist else app.get('total_reviews', 0)

            global_avg = (sum(star * count for star, count in global_dist.items()) / global_total) if global_total > 0 else 0
            sample_avg = (sum(star * count for star, count in sample_dist.items()) / sample_total) if sample_total > 0 else 0

            def format_dist(dist, total):
                if not dist or total == 0: return "No data"
                lines = []
                for star in [5, 4, 3, 2, 1]:
                    count = dist.get(star, 0)
                    pct = (count / total * 100) if total > 0 else 0
                    lines.append(f"{star}★: {count:,} ({pct:.1f}%)")
                return "\n".join(lines)

            global_text = format_dist(global_dist, global_total)
            sample_text = format_dist(sample_dist, sample_total)

            negative_reviews = app.get('negative_reviews', [])[:30]
            positive_reviews = app.get('positive_reviews', [])[:20]
            mixed_reviews = app.get('mixed_reviews', [])[:15]

            def fmt_reviews(revs):
                formatted = []
                for r in revs:
                    text = r.get('Review_Text', '').strip()
                    thumbs = r.get('Thumbs_Up', 0)
                    formatted.append(f'"{text}" (👍 {thumbs})')
                return "\n".join(formatted)

            neg_text = fmt_reviews(negative_reviews)
            pos_text = fmt_reviews(positive_reviews)
            mix_text = fmt_reviews(mixed_reviews)

            app_sections.append(f"""
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
APP {i}: {name}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ALL-TIME STATISTICS:
Total Reviews: {global_total:,}
Average Rating: {global_avg:.2f}★
Distribution:
{global_text}

RECENT SAMPLE:
Total Reviews: {sample_total}
Average Rating: {sample_avg:.2f}★
Distribution:
{sample_text}

NEGATIVE REVIEWS (1-2★):
{neg_text}

POSITIVE REVIEWS (4-5★):
{pos_text}

MIXED REVIEWS (3★):
{mix_text}
""")

        num_apps = len(apps)
        app_name_list = [app.get('name', f'App {i+1}') for i, app in enumerate(apps)]

        if num_apps == 2:
            table_header = f"| Metric | {app_name_list[0]} | {app_name_list[1]} | Winner |"
            table_separator = "|--------|---------|---------|--------|"
        else:
            table_header = f"| Metric | {app_name_list[0]} | {app_name_list[1]} | {app_name_list[2]} | Winner |"
            table_separator = "|--------|---------|---------|---------|--------|"

        insights_sections = []
        for name in app_name_list:
            insights_sections.append(f"""
**{name}:**
1. [Critical insight with data]
2. [Strength or weakness]
3. [Competitive position]""")

        # ✅ FIXED PROMPT WITH FEATURE REQUESTS AND WITHOUT POSITIONING CHART
        prompt = f"""You are analyzing {num_apps} competing mobile apps for a professional competitive intelligence report.

{chr(10).join(app_sections)}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
YOUR TASK
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Generate a comprehensive competitive comparison report in markdown format:

# COMPETITIVE COMPARISON REPORT

## EXECUTIVE SUMMARY

[2-3 paragraphs analyzing the competitive landscape across all {num_apps} apps]

**Overall Winner:** [App name] based on [criteria]

**Key Differentiators:**
- [What sets each app apart]

**Top 3 Insights:**

{chr(10).join(insights_sections)}

---

## OVERALL METRICS COMPARISON

{table_header}
{table_separator}
| All-Time Avg Rating | [X.XX★] | [X.XX★] | {"[X.XX★] |" if num_apps == 3 else ""} [App] |
| Recent Avg Rating | [X.XX★] | [X.XX★] | {"[X.XX★] |" if num_apps == 3 else ""} [App] |
| Total Reviews | [X,XXX] | [X,XXX] | {"[X,XXX] |" if num_apps == 3 else ""} [App] |
| Positive % (4-5★) | [XX.X%] | [XX.X%] | {"[XX.X%] |" if num_apps == 3 else ""} [App] |
| Negative % (1-2★) | [XX.X%] | [XX.X%] | {"[XX.X%] |" if num_apps == 3 else ""} [App] |

---

## RATING DISTRIBUTION ANALYSIS

### All-Time Performance

[Compare lifetime ratings across all {num_apps} apps]

### Recent Performance

[Compare recent sample ratings across all {num_apps} apps]

### Trend Analysis

{chr(10).join([f"**{name}:** [Improving/Declining/Stable - with numbers]" for name in app_name_list])}

---

## THEME-WISE COMPETITIVE ANALYSIS

[Analyze 5-6 key themes relevant to this app category. For each theme:]

### Theme: [Name - auto-detect based on reviews]

**Metrics:**
{table_header.replace("Winner", "Best")}
{table_separator}
| Mention Rate | [XX%] | [XX%] | {"[XX%] |" if num_apps == 3 else ""} [App] |
| Avg Rating in Theme | [X.X★] | [X.X★] | {"[X.X★] |" if num_apps == 3 else ""} [App] |

**Winner:** [App name]

**Key Quotes:**

{chr(10).join([f"*{name}:*" + chr(10) + '> "[Actual quote]" (👍 XX)' for name in app_name_list])}

**Analysis:** [Compare all apps in this theme]

[Repeat for 5-6 themes]

---

## FEATURE REQUESTS & USER DEMANDS

[Analyze what users are explicitly requesting in their reviews]

{chr(10).join([f'''### {name}

**Top Feature Requests:**
1. **[Feature Name]** - [X] mentions
   > "[Actual quote from review where user requests this feature]" (👍 XX)

2. **[Feature Name]** - [X] mentions
   > "[Quote from review]" (👍 XX)

3. **[Feature Name]** - [X] mentions
   > "[Quote from review]" (👍 XX)

**Missing Capabilities vs Competitors:**
- [List 1-2 features that competing apps have but this one doesn't]
''' for name in app_name_list])}

**Competitive Gap Analysis:**
- **Innovation Leader:** [Which app has the most requested features being actively developed?]
- **User-Responsive:** [Which app is most responsive to user demands based on reviews?]
- **Market Opportunity:** [What features are ALL apps missing that users want?]

---

## STANDOUT REVIEWS

### Most Helpful Positive Reviews

{chr(10).join([f"**{name}:**" + chr(10) + '> "[Quote]" (👍 XX)' + chr(10) for name in app_name_list])}

### Most Helpful Negative Reviews

{chr(10).join([f"**{name}:**" + chr(10) + '> "[Quote]" (👍 XX)' + chr(10) for name in app_name_list])}

---

## COMPETITIVE SUMMARY

### Market Positioning

{chr(10).join([f'''**{name}:**
- **Primary Strength:** [Based on data - what they do best]
- **Primary Weakness:** [Based on data - biggest problem]
- **Best For:** [Type of user who would prefer this app]
''' for name in app_name_list])}

### Head-to-Head Winner

**Overall Winner:** [App name] based on [specific metrics: ratings, features, user satisfaction]

**Why:** [2-3 sentences explaining the decision with data support]

---

## ACTIONABLE RECOMMENDATIONS

{chr(10).join([f'''### For {name}

**Immediate Actions (This Week):**
[Specific action based on data]

**Strategic Opportunities (This Month):**
[Based on competitive gaps vs other apps]
''' for name in app_name_list])}

---

**CRITICAL FORMATTING RULES:**

1. ✅ Use TABLES for all metrics comparisons
2. ✅ Include {num_apps} columns in all comparison tables
3. ✅ Include exact numbers - never estimate
4. ✅ Quote users verbatim with thumbs up counts
5. ✅ Declare clear winners for each section
6. ✅ Be brutally honest - don't be diplomatic
7. ✅ Compare all {num_apps} apps fairly
8. ✅ Every claim must have supporting data
9. ✅ Calculate percentages from total review counts
10. ✅ No fabricated quotes - use actual review text provided

Generate the report now."""

        # Call OpenAI
        logger.info(f"Generating comparison for {user['email']} - {len(apps)} apps")

        response = openai.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.7,
            max_tokens=10000
        )

        report_text = response.choices[0].message.content

        # Deduct credits
        new_credits = user['credits_remaining'] - 20
        supabase.table('users').update({
            'credits_remaining': new_credits,
            'last_active': datetime.utcnow().isoformat()
        }).eq('access_token', token).execute()

        # Log usage
        try:
            supabase.table('usage_log').insert({
                'user_id': user['id'],
                'action': 'playstore_compare',
                'credits_used': 20,
                'credits_remaining': new_credits
            }).execute()
        except:
            pass

        logger.info(f"✅ Comparison generated: {len(report_text)} chars")

        return jsonify({'report': report_text, 'credits_remaining': new_credits})

    except Exception as e:
        logger.error(f"Comparison Error: {e}")
        return jsonify({'error': str(e)}), 500

# ✅ ROUTE 3: YOUTUBE PULSE - TOPIC-BASED TREND ANALYSIS
@app.route('/youtube-pulse', methods=['POST'])
def youtube_pulse():
    try:
        data = request.json
        token = data.get('token')
        youtube_api_key = data.get('api_key')
        topics = data.get('topics', [])
        videos_per_topic = data.get('videos_per_topic', 15)
        comments_per_video = data.get('comments_per_video', 100)

        # Validation
        if not token:
            return jsonify({'error': 'Token required'}), 400
        if not youtube_api_key:
            return jsonify({'error': 'YouTube API key required'}), 400
        if not topics or len(topics) == 0:
            return jsonify({'error': 'At least one topic required'}), 400
        if len(topics) > 5:
            return jsonify({'error': 'Maximum 5 topics allowed'}), 400

        # Auth Check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]

        # Credits check
        if user['credits_remaining'] < 30:
            return jsonify({'error': 'Insufficient credits. YouTube Pulse requires 30 credits.'}), 402

        # Validate YouTube API key
        try:
            youtube = build('youtube', 'v3', developerKey=youtube_api_key)
            # Test API key with a simple request
            youtube.search().list(part='id', q='test', maxResults=1).execute()
        except HttpError as e:
            if e.resp.status == 400:
                return jsonify({'error': 'Invalid YouTube API key. Please check your key and try again.'}), 400
            elif e.resp.status == 403:
                return jsonify({'error': 'YouTube API key quota exceeded or API not enabled. Please check Google Cloud Console.'}), 403
            else:
                return jsonify({'error': f'YouTube API error: {str(e)}'}), 500
        except Exception as e:
            return jsonify({'error': f'Failed to validate YouTube API key: {str(e)}'}), 500

        logger.info(f"Starting YouTube Pulse for {user['email']} - {len(topics)} topics")

        # Collect data for all topics
        all_videos_data = []
        total_videos = 0
        total_comments = 0

        for topic in topics:
            topic = topic.strip()
            if not topic:
                continue

            logger.info(f"Processing topic: {topic}")

            # Search for videos
            try:
                video_ids = search_youtube_videos(youtube, topic, videos_per_topic)
                if not video_ids:
                    logger.warning(f"No videos found for topic: {topic}")
                    continue

                # Get video details
                videos_details = get_video_details(youtube, video_ids)

                # Get comments for each video
                for video in videos_details:
                    comments = get_video_comments(youtube, video['video_id'], comments_per_video)
                    video['comments'] = comments
                    total_comments += len(comments)

                    all_videos_data.append({
                        'topic': topic,
                        'video': video
                    })
                    total_videos += 1

            except HttpError as e:
                logger.error(f"YouTube API error for topic '{topic}': {e}")
                continue
            except Exception as e:
                logger.error(f"Error processing topic '{topic}': {e}")
                continue

        if total_videos == 0:
            return jsonify({'error': 'No videos found for any of the provided topics. Please try different keywords.'}), 400

        logger.info(f"Collected {total_videos} videos with {total_comments} comments")

        # Build comprehensive prompt for OpenAI
        prompt = build_youtube_pulse_prompt(topics, all_videos_data, total_videos, total_comments)

        # Call OpenAI
        logger.info(f"Generating YouTube Pulse report for {user['email']}")

        response = openai.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": prompt}],
            temperature=0.7,
            max_tokens=12000
        )

        report_text = response.choices[0].message.content

        # Deduct credits
        new_credits = user['credits_remaining'] - 30
        supabase.table('users').update({
            'credits_remaining': new_credits,
            'last_active': datetime.utcnow().isoformat()
        }).eq('access_token', token).execute()

        # Log usage
        try:
            supabase.table('usage_log').insert({
                'user_id': user['id'],
                'action': 'youtube_pulse',
                'credits_used': 30,
                'credits_remaining': new_credits,
                'metadata': {
                    'topics': topics,
                    'videos_analyzed': total_videos,
                    'comments_analyzed': total_comments
                }
            }).execute()
        except:
            pass

        logger.info(f"✅ YouTube Pulse report generated: {len(report_text)} chars")

        return jsonify({
            'report': report_text,
            'credits_remaining': new_credits,
            'videos_analyzed': total_videos,
            'comments_analyzed': total_comments
        })

    except Exception as e:
        logger.error(f"YouTube Pulse Error: {e}")
        return jsonify({'error': str(e)}), 500

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# YOUTUBE PULSE HELPER FUNCTIONS
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def search_youtube_videos(youtube, query, max_results):
    """Search YouTube for videos matching query"""
    try:
        search_response = youtube.search().list(
            q=query,
            part='id,snippet',
            maxResults=max_results,
            type='video',
            order='relevance',
            relevanceLanguage='en'
        ).execute()

        video_ids = []
        for item in search_response.get('items', []):
            if item['id']['kind'] == 'youtube#video':
                video_ids.append(item['id']['videoId'])

        return video_ids
    except Exception as e:
        logger.error(f"Error searching YouTube: {e}")
        return []

def get_video_details(youtube, video_ids):
    """Get detailed information for a list of video IDs"""
    try:
        videos_response = youtube.videos().list(
            id=','.join(video_ids),
            part='snippet,statistics,contentDetails'
        ).execute()

        videos = []
        for item in videos_response.get('items', []):
            video_data = {
                'video_id': item['id'],
                'title': item['snippet']['title'],
                'channel': item['snippet']['channelTitle'],
                'published_at': item['snippet']['publishedAt'],
                'description': item['snippet'].get('description', '')[:500],  # First 500 chars
                'view_count': int(item['statistics'].get('viewCount', 0)),
                'like_count': int(item['statistics'].get('likeCount', 0)),
                'comment_count': int(item['statistics'].get('commentCount', 0)),
                'duration': item['contentDetails']['duration']
            }
            videos.append(video_data)

        return videos
    except Exception as e:
        logger.error(f"Error getting video details: {e}")
        return []

def get_video_comments(youtube, video_id, max_comments):
    """Get top comments for a video"""
    try:
        comments = []
        request = youtube.commentThreads().list(
            part='snippet',
            videoId=video_id,
            maxResults=min(max_comments, 100),  # API limit is 100 per request
            order='relevance',
            textFormat='plainText'
        )

        response = request.execute()

        for item in response.get('items', []):
            comment = item['snippet']['topLevelComment']['snippet']
            comments.append({
                'text': comment['textDisplay'],
                'author': comment['authorDisplayName'],
                'likes': comment['likeCount'],
                'published_at': comment['publishedAt']
            })

        return comments
    except HttpError as e:
        if e.resp.status == 403:
            # Comments disabled for this video
            logger.warning(f"Comments disabled for video {video_id}")
            return []
        logger.error(f"Error getting comments for video {video_id}: {e}")
        return []
    except Exception as e:
        logger.error(f"Error getting comments: {e}")
        return []

def build_youtube_pulse_prompt(topics, all_videos_data, total_videos, total_comments):
    """Build comprehensive prompt for YouTube Pulse analysis"""

    # Format video data for prompt
    videos_by_topic = {}
    for item in all_videos_data:
        topic = item['topic']
        if topic not in videos_by_topic:
            videos_by_topic[topic] = []
        videos_by_topic[topic].append(item['video'])

    # Build topic sections
    topic_sections = []
    for topic, videos in videos_by_topic.items():
        video_summaries = []
        for v in videos[:20]:  # Limit to top 20 per topic to avoid token limits
            engagement_rate = (v['like_count'] / v['view_count'] * 100) if v['view_count'] > 0 else 0

            # Format comments
            top_comments = []
            for c in v['comments'][:30]:  # Top 30 comments per video
                top_comments.append(f'"{c["text"][:200]}" (👍 {c["likes"]})')

            video_summaries.append(f"""
VIDEO: {v['title']}
Channel: {v['channel']}
Views: {v['view_count']:,} | Likes: {v['like_count']:,} | Comments: {v['comment_count']:,}
Engagement Rate: {engagement_rate:.2f}%
Published: {v['published_at'][:10]}

TOP COMMENTS:
{chr(10).join(top_comments[:30])}
""")

        topic_sections.append(f"""
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
TOPIC: {topic}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Videos Analyzed: {len(videos)}

{chr(10).join(video_summaries)}
""")

    prompt = f"""You are a senior content strategist and trend analyst creating a professional YouTube Pulse report.

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
DATA PROVIDED
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

ANALYSIS SCOPE:
Topics: {', '.join(topics)}
Total Videos Analyzed: {total_videos}
Total Comments Analyzed: {total_comments:,}
Date: {datetime.now().strftime('%B %d, %Y')}

{chr(10).join(topic_sections)}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
YOUR TASK
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Generate a comprehensive YouTube Pulse trend analysis report in markdown format:

# YOUTUBE PULSE REPORT
## Trend Analysis: {' & '.join(topics)}

**Generated:** {datetime.now().strftime('%B %d, %Y')}
**Data Analyzed:** {total_videos} videos, {total_comments:,} comments

---

## EXECUTIVE SUMMARY

[Write 2-3 paragraphs analyzing the overall landscape across all topics. Include:]
- Dominant themes and patterns
- Audience sentiment trends
- Key market opportunities
- Most significant insights

**Key Trends:**
- [Trend 1 with specific numbers]
- [Trend 2 with specific numbers]
- [Trend 3 with specific numbers]

**Market Opportunity:** 
[Biggest gap or opportunity identified]

**Urgency:** 🔴 HIGH / 🟡 MEDIUM / 🟢 LOW

---

## TRENDING VIDEOS BREAKDOWN

### Top Performers by Engagement

[Create a table of top 10 videos across all topics]

| Video Title | Creator | Views | Comments | Engagement Rate | Key Theme |
|-------------|---------|-------|----------|-----------------|-----------|
| [Title] | [Channel] | [Views] | [Count] | [%] | [Theme] |

**Trend Insights:**
- [Pattern 1 from video performance]
- [Pattern 2 from video performance]
- [Pattern 3 from video performance]

---

## COMMENT SENTIMENT ANALYSIS

### Overall Sentiment Distribution

[Analyze comments across all videos]

```
Positive ████████████████░░░░ XX% (X,XXX comments)
Neutral  ██████████░░░░░░░░░░ XX% (X,XXX comments)
Negative ███████░░░░░░░░░░░░░ XX% (X,XXX comments)
```

### Sentiment by Topic

[Create table showing sentiment breakdown per topic]

**Trend Alert:** 
[Highlight any significant sentiment shifts or patterns]

---

## TOP AUDIENCE DEMANDS

[Extract from comments - what viewers are explicitly asking for]

### What Viewers Are Asking For:

1. **[Demand Category]** - [X] mentions, [X]K upvotes
   > "[Actual quote from comments showing this demand]" — @[Author], [Likes] 👍

2. **[Demand Category]** - [X] mentions, [X]K upvotes
   > "[Quote]"

[Continue for top 5-7 demands]

---

## CONTENT GAPS & OPPORTUNITIES

### HIGH Demand, LOW Supply (🎯 OPPORTUNITY)

1. **[Gap Topic]**
   - Demand: [X] requests, [X] views across [X] videos
   - Supply: Only [X]% of analyzed content
   - Gap: [X]x undersupplied
   - **Opportunity:** [Specific content recommendation]

[Identify 3-5 major gaps]

### HIGH Demand, HIGH Supply (⚠️ SATURATED)

[Identify 2-3 saturated topics to avoid]

---

## CREATOR STRATEGY INSIGHTS

### What Top Creators Are Doing Right

[Analyze top performing creators' strategies]

**[Creator Name]** ([Views], [Engagement]%):
- [Strategy 1]
- [Strategy 2]
- [Strategy 3]

### Common Mistakes

❌ **[X]% of creators:**
- [Mistake 1]
- [Mistake 2]
- [Mistake 3]

---

## KEYWORD & TOPIC PERFORMANCE

### Highest Performing Keywords (by engagement)

| Keyword | Avg Views | Avg Comments | Engagement | Trend |
|---------|-----------|--------------|------------|-------|
| [keyword] | [views] | [comments] | [%] | ↑/→/↓ |

**Emerging Keywords:**
- [New keyword 1] (trend explanation)
- [New keyword 2] (trend explanation)

---

## AUDIENCE PAIN POINTS

[From negative/mixed sentiment comments]

### Top 5 Complaints

1. **[Pain Point]** - [X] comments
   > "[Quote showing frustration]"

[Continue for top 5]

---

## MONETIZATION SIGNALS

[What audience is willing to pay for]

### High Intent Keywords:
- "[keyword]" - [X] mentions
- "[keyword]" - [X] mentions

### Products/Services People Are Asking About:
1. [Product] - [X] mentions, [X]% positive sentiment

**Insight:** [Commercial opportunity identified]

---

## ACTIONABLE RECOMMENDATIONS

### For Content Creators:

**IMMEDIATE (This Week):**
[Specific action with data justification]

**SHORT-TERM (This Month):**
[Action with ROI explanation]

**LONG-TERM (This Quarter):**
[Strategic action with competitive positioning]

### For Product Teams:

**IMMEDIATE:**
[Action based on user demands]

**SHORT-TERM:**
[Feature/product opportunity]

**LONG-TERM:**
[Strategic market positioning]

---

## METHODOLOGY

**Data Collection:**
- {total_videos} videos analyzed across {len(topics)} topics
- {total_comments:,} comments extracted
- Engagement metrics: views, likes, comment count

**Analysis Techniques:**
- Sentiment analysis (positive/neutral/negative)
- Keyword frequency mapping
- Demand vs supply gap analysis
- Engagement rate benchmarking

**Limitations:**
- Comments may not represent silent majority
- Engagement rates vary by creator size
- Sample limited to top comments by relevance

---

**CRITICAL FORMATTING RULES:**

1. ✅ Use specific numbers and percentages from the data
2. ✅ Quote actual comments verbatim with like counts
3. ✅ Calculate engagement rates: (likes / views) × 100
4. ✅ Identify clear patterns across multiple videos
5. ✅ Be specific about opportunities and gaps
6. ✅ Use visual charts (█ blocks) for distributions
7. ✅ Include creator names and video titles
8. ✅ Compare topics against each other
9. ✅ Highlight emerging vs declining trends
10. ✅ Make recommendations actionable and specific

Generate the comprehensive report now."""

    return prompt

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# YOUTUBE INTELLIGENCE SUITE - 4 MODES
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# MODE 1: TREND SPOTTER
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calculate_vibe_scores_deep(comments, topic, category_config):
    """DEEP analysis: Sentiment + Requests + Complaints + Viral Phrases"""
    
    from collections import Counter
    
    # PART 1: Basic sentiment (keep existing logic)
    hype_keywords = ['need this', 'wow', 'amazing', 'love it', 'yum', 'where', 'want this', 'incredible', 'awesome', 'delicious', 'best']
    rage_keywords = ['fake', 'staged', 'clickbait', 'cringe', 'gross', 'terrible', 'waste', 'boring', 'overrated', 'dirty', 'unhygienic']

    hype_count = 0
    rage_count = 0
    
    for comment in comments:
        text_lower = comment['text'].lower()
        if any(keyword in text_lower for keyword in hype_keywords):
            hype_count += 1
        elif any(keyword in text_lower for keyword in rage_keywords):
            rage_count += 1

    total = len(comments)
    hype_score = (hype_count / total * 100) if total > 0 else 0
    rage_score = (rage_count / total * 100) if total > 0 else 0

    if hype_score > 60:
        vibe = "POSITIVE"
    elif rage_score > 40:
        vibe = "NEGATIVE"
    else:
        vibe = "MIXED"
    
    # PART 2: Extract what people are ASKING FOR (IMPROVED)
    logger.info("Extracting viewer requests from comments...")
    
    request_keywords = ['where', 'address', 'location', 'price', 'recipe', 'how to', 'want', 'need', 'can you', 'please', 'recommend', 'which', 'when']
    request_comments = []
    
    for comment in comments:
        text_lower = comment['text'].lower()
        if any(keyword in text_lower for keyword in request_keywords) and len(comment['text']) > 10:
            request_comments.append(comment['text'])
    
    logger.info(f"Found {len(request_comments)} potential request comments")
    
    # Use AI to extract common requests
    top_requests = []
    if len(request_comments) >= 5:  # Lower threshold from 10 to 5
        try:
            sample_requests = request_comments[:50]
            
            response = openai.chat.completions.create(
                model="gpt-4o-mini",
                temperature=0.3,
                messages=[{
                    "role": "user",
                    "content": f"""Analyze these viewer comments about "{topic}" and extract the top 3-5 things people are REQUESTING or ASKING FOR.

Comments:
{chr(10).join([f"{i+1}. {c[:150]}" for i, c in enumerate(sample_requests[:30])])}

Focus on:
- Specific dishes/foods people want videos about
- Locations/addresses people are asking for
- Recipes or "how-to" requests
- Recommendations people are seeking

Return ONLY JSON:
{{
  "requests": [
    {{"item": "Pani Puri locations", "frequency": "high"}},
    {{"item": "Recipe for Vada Pav", "frequency": "medium"}}
  ]
}}

Return at least 3 requests if possible."""
                }],
                max_tokens=500
            )
            
            result = parse_json_robust(response.choices[0].message.content)
            top_requests = result.get('requests', [])[:5]
            logger.info(f"✅ Extracted {len(top_requests)} viewer requests")
        except Exception as e:
            logger.error(f"Request extraction failed: {e}")
            # FALLBACK: Manual extraction
            if 'pani puri' in ' '.join(request_comments).lower():
                top_requests.append({'item': 'Pani Puri content', 'frequency': 'mentioned in comments'})
    else:
        logger.info(f"Only {len(request_comments)} request comments, skipping AI extraction")
    
    # PART 3: Extract COMPLAINTS (IMPROVED)
    complaint_keywords = ['expensive', 'overpriced', 'dirty', 'unhygienic', 'bad', 'worst', 'overrated', 'overhyped', 'fake', 'not worth', 'disgusting', 'horrible']
    complaint_comments = []
    
    for comment in comments:
        text_lower = comment['text'].lower()
        if any(keyword in text_lower for keyword in complaint_keywords):
            complaint_comments.append(comment['text'])
    
    logger.info(f"Found {len(complaint_comments)} potential complaint comments")
    
    top_complaints = []
    if len(complaint_comments) >= 3:  # Lower threshold from 5 to 3
        try:
            sample_complaints = complaint_comments[:30]
            
            response = openai.chat.completions.create(
                model="gpt-4o-mini",
                temperature=0.3,
                messages=[{
                    "role": "user",
                    "content": f"""Analyze these negative comments about "{topic}" and extract the top 3-5 COMPLAINTS.

Comments:
{chr(10).join([f"{i+1}. {c[:150]}" for i, c in enumerate(sample_complaints[:20])])}

Return ONLY JSON:
{{
  "complaints": [
    {{"issue": "Hygiene concerns", "frequency": "high"}},
    {{"issue": "Overpriced for portion size", "frequency": "medium"}}
  ]
}}

Focus on actionable, specific complaints."""
                }],
                max_tokens=500
            )
            
            result = parse_json_robust(response.choices[0].message.content)
            top_complaints = result.get('complaints', [])[:5]
            logger.info(f"✅ Extracted {len(top_complaints)} complaints")
        except Exception as e:
            logger.error(f"Complaint extraction failed: {e}")
    else:
        logger.info(f"Only {len(complaint_comments)} complaint comments, skipping AI extraction")
    
    # PART 4: Extract COMMENT THEMES (IMPROVED - Actionable patterns, not random phrases)
    logger.info("Extracting actionable themes from comments...")
    
    comment_themes = []
    
    if len(comments) >= 20:  # Need minimum comments for meaningful analysis
        try:
            # Sample comments for AI analysis
            sample_size = min(100, len(comments))
            sample_comments = [c['text'] for c in comments[:sample_size]]
            
            response = openai.chat.completions.create(
                model="gpt-4o-mini",
                temperature=0.3,
                messages=[{
                    "role": "user",
                    "content": f"""Analyze these {len(sample_comments)} viewer comments about "{topic}" and extract 3-5 ACTIONABLE THEMES.

Comments:
{chr(10).join([f"{i+1}. {c[:200]}" for i, c in enumerate(sample_comments[:50])])}

Focus on patterns that are ACTIONABLE for creators/businesses:

1. **Location Requests**: People asking "where is this?", "address please"
2. **Recipe Requests**: People asking "how to make", "recipe please"
3. **Price Questions**: People skeptical about prices, asking if real
4. **Hygiene Concerns**: People worried about cleanliness
5. **Comparison Requests**: People asking for comparisons between items
6. **Availability Questions**: "Is this available in X city?"
7. **Nostalgia/Memories**: People sharing memories about these foods

Return ONLY valid JSON:
{{
  "themes": [
    {{
      "theme": "Location requests",
      "count": 47,
      "examples": ["Where is this?", "Address please"],
      "action": "Include location/address in video description or pinned comment"
    }},
    {{
      "theme": "Recipe requests", 
      "count": 23,
      "examples": ["How to make this?", "Recipe please"],
      "action": "Create tutorial/recipe video - high demand"
    }}
  ]
}}

Rules:
- Only extract themes mentioned by 5+ commenters
- Provide SPECIFIC action items for each theme
- Focus on what creators/businesses can DO with this info
- Skip generic praise ("nice", "good") - only actionable patterns
- Examples should be actual comment snippets (paraphrased if needed)"""
                }],
                max_tokens=800
            )
            
            result = parse_json_robust(response.choices[0].message.content)
            comment_themes = result.get('themes', [])[:5]
            
            logger.info(f"✅ Extracted {len(comment_themes)} actionable comment themes")
            
        except Exception as e:
            logger.error(f"Comment theme extraction failed: {e}")
            
            # FALLBACK: Manual pattern detection
            logger.info("Using fallback pattern detection")
            
            all_text_lower = ' '.join([c['text'].lower() for c in comments])
            
            # Pattern 1: Location requests
            location_keywords = ['where', 'address', 'location', 'kaha', 'kahan']
            location_count = sum(1 for c in comments if any(k in c['text'].lower() for k in location_keywords))
            
            if location_count >= 5:
                comment_themes.append({
                    'theme': 'Location requests',
                    'count': location_count,
                    'action': 'Add location/address in description and pinned comment'
                })
            
            # Pattern 2: Recipe requests
            recipe_keywords = ['recipe', 'how to make', 'kaise banate', 'how to']
            recipe_count = sum(1 for c in comments if any(k in c['text'].lower() for k in recipe_keywords))
            
            if recipe_count >= 5:
                comment_themes.append({
                    'theme': 'Recipe/tutorial requests',
                    'count': recipe_count,
                    'action': 'Create tutorial content - clear demand exists'
                })
            
            # Pattern 3: Price skepticism
            price_keywords = ['price', 'cost', 'expensive', 'cheap', 'kitna', 'kitne']
            price_count = sum(1 for c in comments if any(k in c['text'].lower() for k in price_keywords))
            
            if price_count >= 5:
                comment_themes.append({
                    'theme': 'Price questions',
                    'count': price_count,
                    'action': 'Show price clearly in video + receipts for authenticity'
                })
            
            # Pattern 4: Hygiene concerns
            hygiene_keywords = ['clean', 'dirty', 'hygiene', 'hygienic', 'saaf']
            hygiene_count = sum(1 for c in comments if any(k in c['text'].lower() for k in hygiene_keywords))
            
            if hygiene_count >= 3:
                comment_themes.append({
                    'theme': 'Hygiene concerns',
                    'count': hygiene_count,
                    'action': 'Film preparation process to show cleanliness'
                })
            
            logger.info(f"✅ Fallback found {len(comment_themes)} themes")
    
    else:
        logger.info(f"Only {len(comments)} comments - skipping theme extraction")
    
    logger.info(f"✅ Final comment themes: {len(comment_themes)}")
    
    return {
        'hype_score': round(hype_score, 1),
        'rage_score': round(rage_score, 1),
        'vibe': vibe,
        'hype_count': hype_count,
        'rage_count': rage_count,
        'top_requests': top_requests,
        'top_complaints': top_complaints,
        'comment_themes': comment_themes,  # NEW: Replaces viral_phrases
        'total_comments': total
    }

@app.route('/youtube-trend-spotter-data', methods=['POST'])
def youtube_trend_spotter_data_only():
    """FREE endpoint - returns only CSV data, no AI analysis"""
    try:
        data = request.json
        token = data.get('token')
        youtube_api_key = data.get('api_key')
        topic = data.get('topic', '')
        timeframe = data.get('timeframe', 30)
        region = data.get('region', 'US')

        # Validation
        if not token or not youtube_api_key or not topic:
            return jsonify({'error': 'Missing required fields'}), 400

        # Auth Check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]

        # Validate YouTube API key
        try:
            youtube = build('youtube', 'v3', developerKey=youtube_api_key)
            youtube.search().list(part='id', q='test', maxResults=1).execute()
        except HttpError as e:
            if e.resp.status == 400:
                return jsonify({'error': 'Invalid YouTube API key'}), 400
            elif e.resp.status == 403:
                return jsonify({'error': 'YouTube API quota exceeded or not enabled'}), 403
            else:
                return jsonify({'error': f'YouTube API error: {str(e)}'}), 500

        logger.info(f"📊 FREE Data Only: {user['email']} - Topic: {topic}")

        # Calculate date filter
        from datetime import timedelta
        published_after = (datetime.utcnow() - timedelta(days=timeframe)).isoformat() + 'Z'

        # Step 1: Search for videos
        search_response = youtube.search().list(
            q=topic,
            part='id,snippet',
            type='video',
            order='viewCount',
            publishedAfter=published_after,
            regionCode=region,
            maxResults=50,
            relevanceLanguage='en'
        ).execute()

        video_ids = [item['id']['videoId'] for item in search_response.get('items', [])]

        if not video_ids:
            return jsonify({'error': 'No videos found for this topic'}), 400

        # Step 2: Get video details
        videos_response = youtube.videos().list(
            id=','.join(video_ids),
            part='snippet,statistics'
        ).execute()

        # Step 3: Get channel details
        channel_ids = list(set([v['snippet']['channelId'] for v in videos_response.get('items', [])]))
        channels_response = youtube.channels().list(
            id=','.join(channel_ids),
            part='statistics'
        ).execute()

        channel_subs = {}
        for channel in channels_response.get('items', []):
            channel_subs[channel['id']] = int(channel['statistics'].get('subscriberCount', 1))

        # Calculate viral scores
        viral_videos = []
        for video in videos_response.get('items', []):
            video_id = video['id']
            channel_id = video['snippet']['channelId']
            title = video['snippet']['title']
            views = int(video['statistics'].get('viewCount', 0))
            subs = channel_subs.get(channel_id, 1)
            viral_score = views / subs if subs > 0 else 0

            if viral_score > 1.0:  # Only viral videos
                published = datetime.strptime(video['snippet']['publishedAt'], '%Y-%m-%dT%H:%M:%SZ')
                days_ago = (datetime.utcnow() - published).days

                viral_videos.append({
                    'video_id': video_id,
                    'title': title,
                    'channel': video['snippet']['channelTitle'],
                    'views': views,
                    'subscribers': subs,
                    'viral_score': round(viral_score, 2),
                    'likes': int(video['statistics'].get('likeCount', 0)),
                    'comments': int(video['statistics'].get('commentCount', 0)),
                    'published_at': video['snippet']['publishedAt'],
                    'days_ago': days_ago,
                    'url': f"https://youtube.com/watch?v={video_id}"
                })

        viral_videos.sort(key=lambda x: x['viral_score'], reverse=True)

        if not viral_videos:
            return jsonify({'error': 'No viral videos found (viral_score > 1.0)'}), 400

        # Build CSV data
        csv_data = []
        for video in viral_videos:
            csv_data.append({
                'Video_Title': video['title'],
                'Channel_Name': video['channel'],
                'Views': video['views'],
                'Subscribers': video['subscribers'],
                'Viral_Score': video['viral_score'],
                'Published_Date': video['published_at'],
                'Days_Ago': video['days_ago'],
                'Likes': video['likes'],
                'Comments': video['comments'],
                'Video_URL': video['url']
            })

        logger.info(f"✅ FREE Data: {len(viral_videos)} videos found")

        # Collect comments from ALL viral videos (FREE - no AI analysis)
        all_comments = []
        videos_to_analyze = len(viral_videos)  # All videos
        comments_per_video = 100  # YouTube API max per call = 100
        
        logger.info(f"📝 FREE: Collecting comments from top {videos_to_analyze} videos...")
        
        for video in viral_videos[:videos_to_analyze]:
            try:
                comments_response = youtube.commentThreads().list(
                    part='snippet',
                    videoId=video['video_id'],
                    maxResults=comments_per_video,
                    order='relevance',
                    textFormat='plainText'
                ).execute()

                for item in comments_response.get('items', []):
                    comment = item['snippet']['topLevelComment']['snippet']
                    all_comments.append({
                        'text': comment['textDisplay'],
                        'likes': comment['likeCount'],
                        'video_title': video['title'],
                        'video_id': video['video_id']
                    })
            except Exception as e:
                logger.warning(f"Could not fetch comments for {video['video_id']}: {e}")
                continue
        
        logger.info(f"📝 FREE: Collected {len(all_comments)} comments")
        
        # Build Comments CSV
        comments_csv_data = []
        for comment in all_comments:
            comments_csv_data.append({
                'Comment_Text': comment.get('text', ''),
                'Likes': comment.get('likes', 0),
                'Video_Title': comment.get('video_title', ''),
                'Video_ID': comment.get('video_id', '')
            })

        # NO CREDITS DEDUCTED - This is FREE

        return jsonify({
            'csv_data': csv_data,
            'comments_csv_data': comments_csv_data,
            'stats': {
                'videos_found': len(viral_videos),
                'comments_collected': len(all_comments),
                'topic': topic,
                'timeframe': timeframe,
                'region': region
            }
        })

    except Exception as e:
        logger.error(f"FREE Data Error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500
@app.route('/youtube-trend-spotter', methods=['POST'])
def youtube_trend_spotter_smart_v2():
    """SMART ROUTER v2: Dynamic threshold + Robust extraction"""
    try:
        data = request.json
        token = data.get('token')
        youtube_api_key = data.get('api_key')
        topic = data.get('topic', '')
        timeframe = data.get('timeframe', 30)
        region = data.get('region', 'US')

        # Validation
        if not token or not youtube_api_key or not topic:
            return jsonify({'error': 'Missing required fields'}), 400

        # Auth Check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]

        # Credits check
        if user['credits_remaining'] < 10:
            return jsonify({'error': 'Insufficient credits. Trend Spotter requires 10 credits.'}), 402

        # Validate YouTube API
        try:
            youtube = build('youtube', 'v3', developerKey=youtube_api_key)
            youtube.search().list(part='id', q='test', maxResults=1).execute()
        except HttpError as e:
            if e.resp.status == 400:
                return jsonify({'error': 'Invalid YouTube API key'}), 400
            elif e.resp.status == 403:
                return jsonify({'error': 'YouTube API quota exceeded'}), 403
            else:
                return jsonify({'error': f'YouTube API error: {str(e)}'}), 500

        logger.info(f"🔬 SMART Trend Spotter v2: {user['email']} - Topic: {topic}")

        # STEP 1: DETECT INTENT (Router)
        category = detect_intent(topic)
        category_config = CATEGORIES[category]

        logger.info(f"📍 Category: {category} | Persona: {category_config['persona']}")

        # STEP 2: Get videos from YouTube
        from datetime import timedelta
        published_after = (datetime.utcnow() - timedelta(days=timeframe)).isoformat() + 'Z'

        search_response = youtube.search().list(
            q=topic,
            part='id,snippet',
            type='video',
            order='viewCount',
            publishedAfter=published_after,
            regionCode=region,
            maxResults=50,
            relevanceLanguage='en'
        ).execute()

        video_ids = [item['id']['videoId'] for item in search_response.get('items', [])]
        if not video_ids:
            return jsonify({'error': 'No videos found'}), 400

        # Get video details
        videos_response = youtube.videos().list(
            id=','.join(video_ids),
            part='snippet,statistics'
        ).execute()

        # Get channel details
        channel_ids = list(set([v['snippet']['channelId'] for v in videos_response.get('items', [])]))
        channels_response = youtube.channels().list(
            id=','.join(channel_ids),
            part='statistics'
        ).execute()

        channel_subs = {}
        for channel in channels_response.get('items', []):
            channel_subs[channel['id']] = int(channel['statistics'].get('subscriberCount', 1))

        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # FIX 1: DYNAMIC THRESHOLD - Always keep top 20
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

        all_videos = []
        for video in videos_response.get('items', []):
            video_id = video['id']
            channel_id = video['snippet']['channelId']
            title = video['snippet']['title']
            views = int(video['statistics'].get('viewCount', 0))
            subs = channel_subs.get(channel_id, 1)
            viral_score = views / subs if subs > 0 else 0

            published = datetime.strptime(video['snippet']['publishedAt'], '%Y-%m-%dT%H:%M:%SZ')
            days_ago = (datetime.utcnow() - published).days

            # Extract universal patterns
            universal_patterns = extract_universal_patterns(title)

            all_videos.append({
                'video_id': video_id,
                'title': title,
                'channel': video['snippet']['channelTitle'],
                'channel_id': channel_id,
                'views': views,
                'subscribers': subs,
                'viral_score': round(viral_score, 2),
                'likes': int(video['statistics'].get('likeCount', 0)),
                'comments': int(video['statistics'].get('commentCount', 0)),
                'published_at': video['snippet']['publishedAt'],
                'days_ago': days_ago,
                'url': f"https://youtube.com/watch?v={video_id}",
                'universal_patterns': universal_patterns
            })

        # Sort by viral score (high to low)
        all_videos.sort(key=lambda x: x['viral_score'], reverse=True)

        # SMART THRESHOLD: Keep videos with viral_score > 1.0, but with limits
        truly_viral = [v for v in all_videos if v['viral_score'] > 1.0]
        
        if len(truly_viral) >= 15:
            # We have enough viral content - use it (cap at 40 to avoid overload)
            viral_videos = truly_viral[:40]
            logger.info(f"✅ Using {len(viral_videos)} truly viral videos (score > 1.0)")
        elif len(truly_viral) >= 10:
            # Some viral content - use all of it
            viral_videos = truly_viral
            logger.info(f"✅ Using all {len(viral_videos)} viral videos")
        else:
            # Not enough viral content - take top 20 regardless
            viral_videos = all_videos[:20]
            logger.info(f"⚠️ Only {len(truly_viral)} truly viral, taking top 20 anyway")

        logger.info(f"📊 Viral score range: {viral_videos[0]['viral_score']:.1f}x to {viral_videos[-1]['viral_score']:.1f}x")

        # NEW: SORT BY VIEWS for table display (highest views first)
        viral_videos_for_table = sorted(viral_videos, key=lambda x: x['views'], reverse=True)
        
        logger.info(f"📊 Top video: {viral_videos_for_table[0]['views']:,} views")

        # FILTER: Only show truly viral videos in table (score > 1.0)
        viral_videos_for_table_filtered = [v for v in viral_videos_for_table if v['viral_score'] >= 1.0]

        # If we have enough viral videos, use filtered list
        if len(viral_videos_for_table_filtered) >= 10:
            viral_videos_for_table = viral_videos_for_table_filtered
            logger.info(f"📊 Table shows {len(viral_videos_for_table)} truly viral videos (score > 1.0)")
        else:
            logger.info(f"⚠️ Only {len(viral_videos_for_table_filtered)} truly viral, showing all {len(viral_videos_for_table)} for table")

        if not viral_videos:
            return jsonify({'error': 'No videos found'}), 400

        # STEP 3: Extract context-aware entities
        all_titles = [v['title'] for v in viral_videos]
        context_entities = extract_context_entities(all_titles, category_config, topic)

        logger.info(f"✅ Extracted {len(context_entities)} context entities")

        # STEP 4: Cluster videos
        clusters = cluster_videos_by_patterns(viral_videos, context_entities, category)

        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
        # FIX 2: ROBUST THEME GENERATION - Never return 0 themes
        # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

        themes = generate_themes_robust(clusters, context_entities, category_config, topic, viral_videos, category)

        # STEP 5: Detect breakouts
        breakouts = detect_breakouts(viral_videos, category_config)

        # STEP 6: Get comments for deep analysis (IMPROVED - Get from ALL videos)
        all_comments = []
        
        # Get comments from top 10 videos (up from 5)
        videos_to_analyze = len(viral_videos)  # All videos
        comments_per_video = 100  # 100 per video for paid
        
        logger.info(f"Collecting comments from top {videos_to_analyze} videos...")
        
        for video in viral_videos[:videos_to_analyze]:
            try:
                comments_response = youtube.commentThreads().list(
                    part='snippet',
                    videoId=video['video_id'],
                    maxResults=comments_per_video,
                    order='relevance',
                    textFormat='plainText'
                ).execute()

                for item in comments_response.get('items', []):
                    comment = item['snippet']['topLevelComment']['snippet']
                    all_comments.append({
                        'text': comment['textDisplay'],
                        'likes': comment['likeCount'],
                        'video_title': video['title'],
                        'video_id': video['video_id']
                    })
            except Exception as e:
                logger.warning(f"Could not get comments for video {video['video_id']}: {e}")
                continue

        logger.info(f"Collected {len(all_comments)} total comments")

        # Calculate DEEP vibe analysis
        vibe_data = calculate_vibe_scores_deep(all_comments, topic, category_config) if all_comments else {
            'hype_score': 0, 
            'rage_score': 0, 
            'vibe': 'UNKNOWN', 
            'hype_count': 0, 
            'rage_count': 0,
            'top_requests': [],
            'top_complaints': [],
            'comment_themes': []  # NEW: Replaces viral_phrases
        }

        # Build CSV
        csv_data = []
        for video in viral_videos:
            csv_data.append({
                'Video_Title': video['title'],
                'Channel_Name': video['channel'],
                'Views': video['views'],
                'Subscribers': video['subscribers'],
                'Viral_Score': video['viral_score'],
                'Published_Date': video['published_at'],
                'Days_Ago': video['days_ago'],
                'Likes': video['likes'],
                'Comments': video['comments'],
                'Video_URL': video['url'],
                'Has_Price': bool(video['universal_patterns']['prices']),
                'Has_Ranking': video['universal_patterns']['rankings'],
                'Has_Comparison': video['universal_patterns']['comparisons']
            })

        # Build Comments CSV
        comments_csv_data = []
        logger.info(f"📝 Building comments CSV from {len(all_comments)} comments")
        for comment in all_comments:
            comments_csv_data.append({
                'Comment_Text': comment.get('text', ''),
                'Likes': comment.get('likes', 0),
                'Video_Title': comment.get('video_title', ''),
                'Video_ID': comment.get('video_id', '')
            })
        logger.info(f"📝 Comments CSV has {len(comments_csv_data)} rows")

        # GENERATE CATEGORY-AWARE REPORT
        sentiment_label = category_config['sentiment_label']
        cluster_label = category_config['cluster_label']
        breakout_label = category_config['breakout_label']
        
        # Build themes section
        themes_text = ""
        for i, theme in enumerate(themes):
            theme_name = str(theme.get('name', 'Theme'))
            theme_count = int(theme.get('video_count', 0))
            theme_pattern = str(theme.get('pattern', ''))
            theme_why = str(theme.get('why_it_works', ''))
            theme_elements = theme.get('key_elements', [])
            theme_examples = theme.get('examples', [])
            theme_saturation = str(theme.get('saturation', 'MEDIUM'))
            theme_creators = str(theme.get('for_creators', ''))
            theme_business = str(theme.get('for_businesses', ''))
            
            elements_str = ', '.join([str(k) for k in theme_elements]) if theme_elements else 'Various approaches'
            
            # Build examples with links (improved matching for truncated titles)
            examples_str = ""
            for ex in theme_examples[:3]:
                # Clean the example (remove trailing ...)
                ex_clean = ex.rstrip('.').rstrip()
                
                # Find the video URL - try multiple matching strategies
                matching_video = None
                for v in viral_videos:
                    v_title = v['title']
                    # Strategy 1: Exact match
                    if v_title == ex:
                        matching_video = v
                        break
                    # Strategy 2: Example is truncated version of title (starts with)
                    if v_title.startswith(ex_clean[:50]):
                        matching_video = v
                        break
                    # Strategy 3: Title contains example (for short examples)
                    if len(ex_clean) > 20 and ex_clean[:40] in v_title:
                        matching_video = v
                        break
                
                if matching_video:
                    views_str = f"{matching_video['views']:,}"
                    display_title = matching_video['title'][:60] + '...' if len(matching_video['title']) > 60 else matching_video['title']
                    examples_str += f"- [{display_title}]({matching_video['url']}) ({views_str} views)\n"
                else:
                    examples_str += f"- {ex}\n"
            
            themes_text += f"""### {i+1}. {theme_name} ({theme_count} videos)

**Pattern:** {theme_pattern}

**Why It Works:** {theme_why}

**Key Elements:** {elements_str}

**Examples:**
{examples_str}

**Saturation:** {theme_saturation}

**For Creators:** {theme_creators}

**For Businesses:** {theme_business}

---

"""
        
        # Build breakouts section
        breakouts_text = ""
        if breakouts:
            for i, b in enumerate(breakouts):
                channel_name = str(b['channel'])
                subs = int(b['subscribers'])
                views = int(b['views'])
                viral_score = int(float(b['viral_score']))
                video_title = str(b['video_title'][:60])
                opportunity = str(b['opportunity'])
                url = b['url']
                
                breakouts_text += f"""### {i+1}. {channel_name} ({subs} subs -> {views:,} views)

**Viral Score:** {viral_score}x  
**Video:** {video_title}...  
**Opportunity:** {opportunity}  
**Link:** {url}

"""
            
            breakouts_section = f"""## 🚀 {breakout_label.upper()}S

{breakouts_text}

**What This Means:**
- Small channels can massively outperform large ones with the right angle
- These creators likely have highly engaged niche audiences
- Consider collaboration or studying their format

---

"""
        else:
            breakouts_section = ""
        
        # Build viral videos table (FIXED: Now sorted by views, not viral score)
        viral_table = ""
        for i, v in enumerate(viral_videos_for_table[:15]):  # CHANGED: Use views-sorted list
            title_short = str(v['title'][:45]).replace('|', '-')
            channel_short = str(v['channel'][:20]).replace('|', '-')
            viral_score = v['viral_score']
            views = v['views']
            url = v['url']
            
            viral_table += f"| {i+1} | {title_short}... | {channel_short} | {viral_score}x | {views:,} | [Watch]({url}) |\n"
        
        # Vibe section
        hype_score = vibe_data.get('hype_score', 0)
        rage_score = vibe_data.get('rage_score', 0)
        vibe = vibe_data.get('vibe', 'UNKNOWN')
        hype_count = vibe_data.get('hype_count', 0)
        rage_count = vibe_data.get('rage_count', 0)
        
        if vibe == 'POSITIVE':
            vibe_verdict = "✅ **Safe to Copy** - Audience loves this trend!"
        elif vibe == 'MIXED':
            vibe_verdict = "⚠️ **Mixed Reception** - Proceed with caution"
        elif vibe == 'NEGATIVE':
            vibe_verdict = "❌ **Do Not Touch** - Negative audience sentiment"
        else:
            vibe_verdict = ""
        
        # NEW: Build comment insights section (UPDATED - Comment Themes instead of Viral Phrases)
        comment_insights_section = ""
        
        top_requests = vibe_data.get('top_requests', [])
        top_complaints = vibe_data.get('top_complaints', [])
        comment_themes = vibe_data.get('comment_themes', [])  # NEW: Replaces viral_phrases
        total_comments = len(all_comments)  # Use actual count for consistency with CSV
        
        # Show section if we have ANY insights
        if top_requests or top_complaints or comment_themes:
            comment_insights_section = f"""## 💬 WHAT VIEWERS WANT

**Comments Analyzed:** {total_comments:,}

"""
            
            if top_requests:
                requests_text = '\n'.join([
                    f"- **{req.get('item', 'Item')}** ({req.get('frequency', 'mentioned')} demand)"
                    for req in top_requests
                ])
                comment_insights_section += f"""### 🙋 Most Requested

{requests_text}

**Opportunity:** These are content gaps - high demand, potentially low supply.

"""
            
            if top_complaints:
                complaints_text = '\n'.join([
                    f"- **{comp.get('issue', 'Issue')}** ({comp.get('frequency', 'mentioned')} frequency)"
                    for comp in top_complaints
                ])
                comment_insights_section += f"""### ⚠️ Common Complaints

{complaints_text}

**Action:** Address these concerns proactively in your content.

"""
            
            # NEW: Comment Themes Section (replaces Viral Phrases)
            if comment_themes:
                comment_themes_text = '\n'.join([
                    f"- **{theme.get('theme', 'Theme')}** ({theme.get('count', 0)} comments)\n  → *Action: {theme.get('action', 'N/A')}*"
                    for theme in comment_themes
                ])
                
                comment_insights_section += f"""### 🗣️ Comment Themes

{comment_themes_text}

**Insight:** These patterns show what your audience needs - actionable opportunities.

"""
            
            comment_insights_section += "---\n\n"
        else:
            logger.warning("No comment insights to display")
        
        # Calculate stats
        min_days = min([v['days_ago'] for v in viral_videos[:5]])
        max_days = max([v['days_ago'] for v in viral_videos[:5]])
        top_channel = viral_videos[0]['channel']
        top_subs = viral_videos[0]['subscribers']
        top_viral = viral_videos[0]['viral_score']
        
        top_10_likes = sum([v['likes'] for v in viral_videos[:10]])
        top_10_views = sum([v['views'] for v in viral_videos[:10]])
        avg_engagement = (top_10_likes / top_10_views * 100) if top_10_views > 0 else 0

        # Build final report
        report = f"""# 🔍 TREND SPOTTER REPORT
## {topic}

**Analyzed by:** {category_config['persona']}  
**Category:** {category.replace('_', ' ').title()}  
**Analysis Period:** Last {int(timeframe)} days  
**Region:** {str(region)}  
**Videos Analyzed:** {len(viral_videos)}  
**Comments Analyzed:** {total_comments:,}

---

## 📊 {sentiment_label.upper()}

**Overall Sentiment:**
- 🎉 Hype Score: {hype_score}% ({hype_count} positive comments)
- 😡 Rage Score: {rage_score}% ({rage_count} negative comments)
- **Vibe: {vibe}**

{vibe_verdict}

---

## 🔥 {cluster_label.upper()} DETECTED

{themes_text}

{comment_insights_section}

## 🏆 TOP VIRAL VIDEOS

| Rank | Title | Channel | Viral Score | Views | Link |
|------|-------|---------|-------------|-------|------|
{viral_table}

**Viral Score** = Views ÷ Channel Subscribers (>1.0 = Outperforming average)

---

{breakouts_section}

## 💡 QUICK STATS

- **Peak Performance:** Videos posted {min_days} - {max_days} days ago
- **Top Performer:** {top_channel} ({top_subs:,} subs, {top_viral}x viral)
- **Avg Engagement:** {avg_engagement:.2f}% like rate

---

**CSV contains all {len(viral_videos)} viral videos with pattern indicators**
"""

        # Build executive summary
        # Deduplicate theme names for summary
        unique_theme_names = []
        for t in themes[:3]:
            theme_name = t['name']
            if theme_name not in unique_theme_names:
                unique_theme_names.append(theme_name)
        
        creator_themes = ', '.join(unique_theme_names[:2]) if unique_theme_names else 'top formats'
        creator_wants = ', '.join([r.get('item', 'item') for r in top_requests[:3]]) if top_requests else 'viewer requests'
        creator_concerns = ', '.join([c.get('issue', 'issue') for c in top_complaints[:2]]) if top_complaints else 'common concerns'
        
        business_demand = ', '.join([r.get('item', 'item') for r in top_requests[:2]]) if top_requests else 'high demand areas'
        business_pain = ', '.join([c.get('issue', 'issue') for c in top_complaints[:2]]) if top_complaints else 'pain points'
        
        content_gaps = ""
        if top_requests:
            content_gaps = f"""**Content Gaps:**
{chr(10).join([f"- 🎯 {req.get('item', 'Item')} ({req.get('frequency', 'mentioned')} demand)" for req in top_requests[:3]])}
"""
        
        immediate_action1 = top_requests[0].get('item', 'top viewer requests') if top_requests else 'top viewer requests'
        immediate_action2 = top_complaints[0].get('issue', 'common concerns') if top_complaints else 'common concerns'
        short_term1 = top_requests[1].get('item', 'viewer needs') if len(top_requests) > 1 else 'viewer needs'
        short_term2 = themes[0]['name'] if themes else 'top performing format'
        theme_saturation = themes[0].get('saturation', 'MEDIUM') if themes else 'MEDIUM'
        
        key_takeaways_section = f"""---

## 📋 KEY TAKEAWAYS

**For Creators:**
- ✅ Top formats: {creator_themes}
- ✅ Viewers want: {creator_wants}
- ⚠️ Address concerns: {creator_concerns}

**For Businesses:**
- ✅ High demand areas: {business_demand}
- ⚠️ Pain points to solve: {business_pain}

{content_gaps}

---

## 🎬 RECOMMENDED ACTIONS

**Immediate:**
1. Create content addressing: {immediate_action1}
2. Address pain point: {immediate_action2}

**Short-term:**
3. Fill content gap: {short_term1}
4. Leverage trend: {short_term2}

**Long-term:**
5. Monitor: Comment themes for evolving audience needs
6. Track: Saturation levels of top themes (currently {theme_saturation})
"""
        
        # Insert before final CSV note
        report = report.replace(
            f"**CSV contains all {len(viral_videos)} viral videos",
            f"{key_takeaways_section}\n\n**CSV contains all {len(viral_videos)} viral videos"
        )

        # Deduct credits
        new_credits = user['credits_remaining'] - 10
        supabase.table('users').update({
            'credits_remaining': new_credits,
            'last_active': datetime.utcnow().isoformat()
        }).eq('access_token', token).execute()

        # Log usage
        try:
            supabase.table('usage_log').insert({
                'user_id': user['id'],
                'action': 'youtube_trend_spotter_smart_v2',
                'credits_used': 10,
                'credits_remaining': new_credits,
                'metadata': {
                    'topic': topic,
                    'category': category,
                    'videos_analyzed': len(viral_videos),
                    'themes_found': len(themes),
                    'breakouts_found': len(breakouts)
                }
            }).execute()
        except:
            pass

        logger.info(f"✅ SMART Trend Spotter v2: {len(viral_videos)} videos, {len(themes)} themes")

        return jsonify({
            'report': report,
            'csv_data': csv_data,
            'comments_csv_data': comments_csv_data,
            'credits_remaining': new_credits,
            'stats': {
                'videos_analyzed': len(viral_videos),
                'comments_analyzed': len(all_comments),
                'vibe': vibe_data.get('vibe', 'UNKNOWN'),
                'themes_found': len(themes),
                'breakouts_found': len(breakouts),
                'detected_category': category,
                'persona_used': category_config['persona']
            }
        })

    except Exception as e:
        logger.error(f"Smart Trend Spotter v2 Error: {e}")
        import traceback
        traceback.print_exc()
        return jsonify({'error': str(e)}), 500


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# NEW FUNCTION: ROBUST THEME GENERATION (Never returns 0 themes)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def generate_themes_robust(clusters, context_entities, category_config, topic, all_videos, category):
    """Generate themes with fallback - NEVER returns empty"""

    themes = []
    
    # 1. Try pattern-based clustering first
    for cluster_name, videos in clusters.items():
        if len(videos) < 2: continue
        theme = generate_theme_from_cluster_safe(cluster_name, videos, category_config, topic, context_entities)
        if theme: themes.append(theme)

    # If we got themes from clustering, deduplicate and return them
    if themes:
        themes = deduplicate_themes(themes)
        themes.sort(key=lambda x: x['video_count'], reverse=True)
        return themes

    # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    # FALLBACK: AI extracts themes directly from titles
    # ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
    
    extraction_guides = {
        'TECH_SAAS': "Group by: Product Model, Use Case, and Controversy",
        'PHYSICAL_GOODS': "Group by: Brand+Model, Problems, and Price Tiers",
        'FOOD_TRAVEL': "Group by: Specific Dishes, Restaurant Type, and Price Point",
        'MEDIA_ENTERTAINMENT': "Group by: Title, Genre, and Discussion Type",
        'EDUCATION_HOWTO': "Group by: Skill Level, Method, and Time Commitment"
    }
    
    all_titles = [v['title'] for v in all_videos[:15]]
    guide = extraction_guides.get(category, "Group by: Main Topic, Approach, and Patterns")

    try:
        response = openai.chat.completions.create(
            model="gpt-4o-mini",
            temperature=0.3,
            messages=[
                {"role": "system", "content": "You are a Data Analyst. Return ONLY valid JSON."}, 
                {"role": "user", "content": f"""Analyze these titles about '{topic}' and find 3-4 DISTINCT themes.

Titles:
{chr(10).join([f"- {t}" for t in all_titles])}

CRITICAL RULES FOR THEME NAMES:
1. Each theme name must be COMPLETELY DIFFERENT from the others
2. DO NOT use the same keywords in multiple theme names
3. Focus on what makes each cluster UNIQUE, not what they share

BAD EXAMPLE (DO NOT DO THIS):
- Theme 1: "Budget Gaming Laptop Showdown"
- Theme 2: "Budget Gaming Laptop Showdown: Best in India"
- Theme 3: "Budget Gaming Laptop Reviews"
(All three use "Budget Gaming Laptop" - TOO SIMILAR!)

GOOD EXAMPLE (DO THIS):
- Theme 1: "Anti-Gaming Laptop Sentiment" (criticism/skepticism videos)
- Theme 2: "Lenovo LOQ 15 Model Focus" (specific product reviews)
- Theme 3: "Sales Event Buying Guides" (Amazon/Flipkart festival content)
- Theme 4: "Laptop vs Desktop Debates" (comparison videos)
(Each name is DISTINCT and describes unique angle)

{guide}

Return JSON: {{ "themes": [ {{ "name": "...", "pattern": "...", "examples": ["..."], "why_it_works": "...", "for_creators": "...", "for_businesses": "...", "saturation": "MEDIUM" }} ] }}

Remember: Theme names MUST be unique and describe different angles/patterns!"""}
            ]
        )

        raw_content = response.choices[0].message.content.strip()
        
        # CLEANING LOGIC
        cleaned = raw_content.replace('```json', '').replace('```', '').strip()
        import json
        import re
        
        ai_themes = []
        try:
            # Try parsing cleaned string
            result = json.loads(cleaned)
            ai_themes = result.get('themes', [])
        except:
            # Try regex extraction
            json_match = re.search(r'\{.*\}', cleaned, re.DOTALL)
            if json_match:
                try:
                    result = json.loads(json_match.group(0))
                    ai_themes = result.get('themes', [])
                except:
                    pass

        # === THE FIX IS HERE ===
        # If AI failed to give us themes, Force a Manual Fallback
        if not ai_themes:
            raise Exception("AI returned 0 themes or invalid JSON")

        # Convert AI format to App format
        for theme_data in ai_themes:
            # Find matching videos for counts
            related_vids = [v for v in all_videos if any(ex in v['title'] for ex in theme_data.get('examples', []))]
            count = len(related_vids) if related_vids else max(2, len(all_videos)//3)
            
            themes.append({
                'name': theme_data.get('name', 'Viral Trend'),
                'pattern': theme_data.get('pattern', 'High engagement pattern'),
                'video_count': count,
                'examples': theme_data.get('examples', all_titles[:3]),
                'key_elements': [],
                'why_it_works': theme_data.get('why_it_works', 'Strong audience interest'),
                'for_creators': theme_data.get('for_creators', 'Model after these examples'),
                'for_businesses': theme_data.get('for_businesses', 'Sponsorship opportunity'),
                'saturation': theme_data.get('saturation', 'MEDIUM')
            })

        # Deduplicate AI-generated themes
        themes = deduplicate_themes(themes)
        return themes

    except Exception as e:
        logger.error(f"Fallback theme generation failed: {e}")
        
        # MANUAL FALLBACK (The Safety Net)
        # This runs if AI fails, ensuring the user ALWAYS sees a theme.
        return [{
            'name': f'Trending Content in {topic}',
            'pattern': 'High viral velocity detected across these videos',
            'video_count': len(all_videos),
            'examples': [v['title'] for v in all_videos[:3]],
            'key_elements': ['Viral Outliers', 'High Engagement'],
            'why_it_works': 'These videos are significantly outperforming their channel averages.',
            'for_creators': 'Analyze the titles and thumbnails of the top 3 examples.',
            'for_businesses': 'These topics have high current attention.',
            'saturation': 'HIGH'
        }]


def generate_theme_from_cluster_safe(cluster_name, videos, category_config, topic, context_entities=None):
    """Safe theme generation with AI for SPECIFIC actionable advice"""
    try:
        pattern_type = cluster_name
        cluster_videos = videos
        cluster = {
            'size': len(videos),
            'key_elements': [v.get('title', '')[:30] for v in videos[:5]]
        }
        
        if context_entities is None:
            context_entities = []
        
        # Generate theme with AI (IMPROVED PROMPT for specific advice)
        try:
            response = openai.chat.completions.create(
                model="gpt-4o-mini",
                temperature=0.3,
                messages=[{
                    "role": "user",
                    "content": f"""You are analyzing a cluster of {cluster['size']} viral YouTube videos about "{topic}".

Cluster Details:
- Pattern Type: {pattern_type}
- Videos: {chr(10).join([f'  - {v["title"][:80]}' for v in cluster_videos[:5]])}
- Common Elements: {', '.join(cluster['key_elements'][:5]) if cluster['key_elements'] else 'Various'}

Context Entities Found:
{chr(10).join([f"- {e['name']} ({e['count']}x)" for e in context_entities[:10]]) if context_entities else "None extracted"}

Generate a theme analysis with SPECIFIC, ACTIONABLE advice.

CRITICAL FOR THEME NAME:
- DO NOT use generic words like "Showdown", "Comparison", "Challenge" unless truly unique
- Name should describe the UNIQUE ANGLE (e.g., "Anti-Gym Skepticism", "Equipment Testing Format", "30-Day Transformation Series")
- Each theme across the report MUST have a COMPLETELY DIFFERENT name structure

Return ONLY valid JSON:
{{
  "name": "SPECIFIC theme name (e.g., 'Bihari Samosa Ghanta Phenomenon', NOT 'Food Trend')",
  "pattern": "What makes these videos similar (be specific about dishes/formats/angles)",
  "why_it_works": "Psychological/strategic reason this pattern succeeds (specific, not generic)",
  "key_elements": ["element1", "element2", "element3"],
  "for_creators": "SPECIFIC tactical advice (e.g., 'Film geographic displacement stories: Show regional foods in unexpected cities like X food in London' NOT 'Study top performers')",
  "for_businesses": "SPECIFIC business application (e.g., 'Consider pop-up locations in unexpected markets' NOT 'Consider partnerships')",
  "saturation": "LOW/MEDIUM/HIGH"
}}

CRITICAL RULES:
1. Theme name must be SPECIFIC (mention actual dishes/formats if applicable)
2. "for_creators" must give TACTICAL advice creators can execute tomorrow
3. "for_businesses" must suggest specific strategies, not vague partnerships
4. Use actual entity names from Context Entities when relevant
5. NEVER say "Study top performers" or "Consider partnerships" - too generic!

Examples of GOOD advice:
- "Film your content in the first 3 seconds with a price reveal (price hooks get 2x engagement)"
- "Create challenge format around regional staples (e.g., 'Vada Pav Challenge' drove 42M views)"
- "Use geographic displacement: Show traditional foods in unexpected locations (Bihar food in London)"
- "Lead with controversy words: 'Exposed', 'Over Hyped' drive 3x engagement but polarize audience"

Examples of BAD advice (DON'T use these):
- "Study top performers in this cluster"
- "Consider partnerships"
- "Focus on quality content"
- "Engage with your audience"
"""
                }]
            )

            theme_data = parse_json_robust(response.choices[0].message.content)
            
            # Validate that advice is specific (not generic)
            creators_advice = theme_data.get('for_creators', '')
            business_advice = theme_data.get('for_businesses', '')
            
            # Check for generic phrases and enhance if found
            generic_phrases = ['study top performers', 'consider partnerships', 'focus on quality', 'engage with']
            
            if any(phrase in creators_advice.lower() for phrase in generic_phrases):
                logger.warning("AI returned generic creator advice, enhancing...")
                
                # Add specific tactical enhancement based on pattern type
                if pattern_type == 'price_value':
                    theme_data['for_creators'] = f"Lead with price in first 3 seconds - format: 'Only ₹X!' in thumbnail. Price-shock videos average 2-3x higher CTR."
                elif pattern_type in ['entity_dish', 'entity_phrase']:
                    # Use actual entity names
                    if context_entities:
                        entity_name = context_entities[0]['name']
                        theme_data['for_creators'] = f"Create content series around '{entity_name}' - this entity appears {context_entities[0]['count']}x, showing strong audience interest."
                    else:
                        theme_data['for_creators'] = f"Replicate this format with other regional specialties - proven pattern with {cluster['size']} successful videos."
                elif pattern_type == 'comparison':
                    theme_data['for_creators'] = "Format: 'X vs Y Challenge' or 'Viral vs Famous' - comparison format drives debate in comments (2x engagement)."
                else:
                    theme_data['for_creators'] = f"Analyze why these {cluster['size']} videos succeeded and apply their hook structure to your niche."
            
            if any(phrase in business_advice.lower() for phrase in generic_phrases):
                logger.warning("AI returned generic business advice, enhancing...")
                
                if pattern_type == 'price_value':
                    theme_data['for_businesses'] = "Create 'challenge menus' at specific price points - highly shareable format."
                else:
                    theme_data['for_businesses'] = f"Sponsor creators making content in this theme ({cluster['size']} videos = proven demand). Focus on product placement, not direct ads."
            
            theme_data['video_count'] = cluster['size']
            theme_data['examples'] = [v['title'][:60] + '...' for v in cluster_videos[:3]]
            
            logger.info(f"✅ Generated specific theme: {theme_data['name']}")
            return theme_data

        except Exception as e:
            logger.error(f"Theme generation failed: {e}")
            
            # FALLBACK with specific defaults
            theme_name = f"{pattern_type.replace('_', ' ').title()} Pattern"
            if context_entities and pattern_type in ['entity_dish', 'entity_phrase']:
                theme_name = f"{context_entities[0]['name']} Focus"
            
            creators_advice = f"Replicate this {pattern_type} pattern - proven with {cluster['size']} viral videos in your niche."
            business_advice = f"Partner with creators making {pattern_type}-focused content - demonstrated audience demand."
            
            return {
                'name': theme_name,
                'video_count': cluster['size'],
                'pattern': f"{cluster['size']} videos following similar {pattern_type} structure",
                'why_it_works': 'Pattern shows consistent engagement across multiple creators',
                'key_elements': cluster['key_elements'][:5] if cluster['key_elements'] else ['Various approaches'],
                'for_creators': creators_advice,
                'for_businesses': business_advice,
                'saturation': 'MEDIUM',
                'examples': [v['title'][:60] + '...' for v in cluster_videos[:3]]
            }
            
    except Exception as e:
        logger.error(f"Theme generation error: {e}")
        return None

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# MODE 2: INFLUENCER SCOUT
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

def calculate_parasocial_score(comments, creator_name):
    """Calculate how much audience talks about creator vs just content"""

    creator_focused = 0
    total = len(comments)

    creator_keywords = ['you', 'your', 'proud', 'love you', creator_name.lower()]

    for comment in comments:
        text_lower = comment['text'].lower()

        # Check if comment references the creator personally
        if any(keyword in text_lower for keyword in creator_keywords):
            # Additional check: not just "thank you" (common generic phrase)
            if 'thank you' not in text_lower or len(text_lower.split()) > 3:
                creator_focused += 1

    parasocial_score = (creator_focused / total * 100) if total > 0 else 0

    # Classify loyalty
    if parasocial_score > 50:
        loyalty = "HIGH"
    elif parasocial_score > 25:
        loyalty = "MEDIUM"
    else:
        loyalty = "LOW"

    return {
        'parasocial_score': round(parasocial_score, 1),
        'loyalty': loyalty,
        'creator_focused': creator_focused
    }

@app.route('/youtube-influencer-scout', methods=['POST'])
def youtube_influencer_scout():
    try:
        data = request.json
        token = data.get('token')
        youtube_api_key = data.get('api_key')
        niche = data.get('niche', '')
        min_subs = data.get('min_subs', 10000)
        max_subs = data.get('max_subs', 500000)

        # Validation
        if not token or not youtube_api_key or not niche:
            return jsonify({'error': 'Missing required fields'}), 400

        # Auth Check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]

        # Credits check
        if user['credits_remaining'] < 10:
            return jsonify({'error': 'Insufficient credits. Influencer Scout requires 10 credits.'}), 402

        # Validate YouTube API key
        try:
            youtube = build('youtube', 'v3', developerKey=youtube_api_key)
            youtube.search().list(part='id', q='test', maxResults=1).execute()
        except HttpError as e:
            if e.resp.status == 400:
                return jsonify({'error': 'Invalid YouTube API key'}), 400
            elif e.resp.status == 403:
                return jsonify({'error': 'YouTube API quota exceeded'}), 403
            else:
                return jsonify({'error': f'YouTube API error: {str(e)}'}), 500

        logger.info(f"Influencer Scout started for {user['email']} - Niche: {niche}")

        # Step 1: Search for videos in niche to find channels
        search_response = youtube.search().list(
            q=niche,
            part='id,snippet',
            type='video',
            order='relevance',
            maxResults=50
        ).execute()

        # Extract unique channel IDs
        channel_ids = list(set([item['snippet']['channelId'] for item in search_response.get('items', [])]))

        # Step 2: Get channel details
        channels_response = youtube.channels().list(
            id=','.join(channel_ids),
            part='snippet,statistics,contentDetails'
        ).execute()

        # Filter by subscriber range
        filtered_channels = []
        for channel in channels_response.get('items', []):
            subs = int(channel['statistics'].get('subscriberCount', 0))
            if min_subs <= subs <= max_subs:
                filtered_channels.append({
                    'channel_id': channel['id'],
                    'name': channel['snippet']['title'],
                    'subscribers': subs,
                    'total_views': int(channel['statistics'].get('viewCount', 0)),
                    'video_count': int(channel['statistics'].get('videoCount', 0)),
                    'uploads_playlist': channel['contentDetails']['relatedPlaylists']['uploads']
                })

        if not filtered_channels:
            return jsonify({'error': 'No channels found in the specified subscriber range'}), 400

        # Step 3: Get recent videos for each channel and calculate engagement
        influencers = []

        for channel in filtered_channels[:20]:  # Limit to top 20 to save quota
            try:
                # Get last 5 videos
                playlist_response = youtube.playlistItems().list(
                    playlistId=channel['uploads_playlist'],
                    part='contentDetails',
                    maxResults=5
                ).execute()

                video_ids = [item['contentDetails']['videoId'] for item in playlist_response.get('items', [])]

                if not video_ids:
                    continue

                # Get video statistics
                videos_response = youtube.videos().list(
                    id=','.join(video_ids),
                    part='statistics,snippet'
                ).execute()

                total_views = 0
                total_likes = 0
                total_comments = 0
                recent_titles = []

                for video in videos_response.get('items', []):
                    total_views += int(video['statistics'].get('viewCount', 0))
                    total_likes += int(video['statistics'].get('likeCount', 0))
                    total_comments += int(video['statistics'].get('commentCount', 0))
                    recent_titles.append(video['snippet']['title'])

                avg_views = total_views / len(video_ids) if video_ids else 0
                avg_likes = total_likes / len(video_ids) if video_ids else 0
                avg_comments = total_comments / len(video_ids) if video_ids else 0

                # Calculate engagement score
                engagement_rate = ((avg_likes + avg_comments) / avg_views * 100) if avg_views > 0 else 0

                # Get comments from top video for parasocial analysis
                top_video_id = video_ids[0] if video_ids else None
                comments_data = []

                if top_video_id:
                    try:
                        comments_response = youtube.commentThreads().list(
                            part='snippet',
                            videoId=top_video_id,
                            maxResults=50,
                            order='relevance',
                            textFormat='plainText'
                        ).execute()

                        for item in comments_response.get('items', []):
                            comment = item['snippet']['topLevelComment']['snippet']
                            comments_data.append({
                                'text': comment['textDisplay'],
                                'likes': comment['likeCount']
                            })
                    except:
                        pass

                # Calculate parasocial score
                parasocial_data = calculate_parasocial_score(comments_data, channel['name']) if comments_data else {
                    'parasocial_score': 0, 'loyalty': 'UNKNOWN', 'creator_focused': 0
                }

                # Classify archetype using AI
                try:
                    archetype_response = openai.chat.completions.create(
                        model="gpt-4o-mini",
                        messages=[{
                            "role": "user",
                            "content": f"""Analyze this YouTuber and classify them into ONE archetype.

Channel: {channel['name']}
Recent video titles:
{chr(10).join([f"- {t}" for t in recent_titles])}

Archetypes: Educator, Entertainer, Reviewer, Vlogger, Tutorial Creator, Commentary/Ranter, Product Showcase

Return only the archetype name."""
                        }],
                        temperature=0.3,
                        max_tokens=50
                    )
                    archetype = archetype_response.choices[0].message.content.strip()
                except:
                    archetype = "Unknown"

                # Find top loyalty comment
                top_loyalty_comment = ""
                if comments_data:
                    creator_comments = [c for c in comments_data if any(word in c['text'].lower() for word in ['you', channel['name'].lower(), 'proud', 'love'])]
                    if creator_comments:
                        top_loyalty_comment = max(creator_comments, key=lambda x: x['likes'])['text'][:200]

                influencers.append({
                    'channel_name': channel['name'],
                    'channel_id': channel['channel_id'],
                    'subscribers': channel['subscribers'],
                    'avg_views': int(avg_views),
                    'avg_likes': int(avg_likes),
                    'avg_comments': int(avg_comments),
                    'engagement_rate': round(engagement_rate, 2),
                    'parasocial_score': parasocial_data['parasocial_score'],
                    'loyalty': parasocial_data['loyalty'],
                    'archetype': archetype,
                    'recent_videos': ', '.join(recent_titles),
                    'top_loyalty_comment': top_loyalty_comment,
                    'channel_url': f"https://youtube.com/channel/{channel['channel_id']}"
                })

            except Exception as e:
                logger.error(f"Error processing channel {channel['name']}: {e}")
                continue

        # Sort by engagement rate
        influencers.sort(key=lambda x: x['engagement_rate'], reverse=True)

        if not influencers:
            return jsonify({'error': 'No influencers found with sufficient data'}), 400

        # Build CSV data
        csv_data = []
        for inf in influencers:
            csv_data.append({
                'Channel_Name': inf['channel_name'],
                'Subscribers': inf['subscribers'],
                'Avg_Views': inf['avg_views'],
                'Avg_Likes': inf['avg_likes'],
                'Avg_Comments': inf['avg_comments'],
                'Engagement_Rate': inf['engagement_rate'],
                'Parasocial_Score': inf['parasocial_score'],
                'Loyalty_Level': inf['loyalty'],
                'Archetype': inf['archetype'],
                'Top_Loyalty_Comment': inf['top_loyalty_comment'],
                'Recent_Videos': inf['recent_videos'],
                'Channel_URL': inf['channel_url']
            })

        # Generate report
        report = f"""# 🤝 INFLUENCER SCOUT REPORT
## {niche}

**Subscriber Range:** {min_subs:,} - {max_subs:,}
**Influencers Found:** {len(influencers)}

---

## 🏆 TOP INFLUENCERS BY ENGAGEMENT

| Rank | Channel | Subs | Engagement | Loyalty | Archetype |
|------|---------|------|------------|---------|-----------|
{chr(10).join([f"| {i+1} | {inf['channel_name'][:30]} | {inf['subscribers']:,} | {inf['engagement_rate']:.2f}% | {inf['loyalty']} | {inf['archetype']} |" for i, inf in enumerate(influencers[:10])])}

---

## 💎 HIGH LOYALTY CREATORS

{chr(10).join([f'''### {inf['channel_name']}
- **Subscribers:** {inf['subscribers']:,}
- **Engagement Rate:** {inf['engagement_rate']:.2f}%
- **Parasocial Score:** {inf['parasocial_score']:.1f}%
- **Loyalty:** {inf['loyalty']}
- **Archetype:** {inf['archetype']}
- **Why:** {'Audience has strong personal connection to creator' if inf['loyalty'] == 'HIGH' else 'Audience engages with content but less personal connection'}
- **Top Comment:** "{inf['top_loyalty_comment'][:150]}..."

''' for inf in influencers[:5] if inf['loyalty'] in ['HIGH', 'MEDIUM']])}

---

## 📊 ENGAGEMENT INSIGHTS

**Best Performers:**
- 🥇 **{influencers[0]['channel_name']}**: {influencers[0]['engagement_rate']:.2f}% engagement ({influencers[0]['loyalty']} loyalty)
- 🥈 **{influencers[1]['channel_name'] if len(influencers) > 1 else 'N/A'}**: {influencers[1]['engagement_rate']:.2f}% engagement
- 🥉 **{influencers[2]['channel_name'] if len(influencers) > 2 else 'N/A'}**: {influencers[2]['engagement_rate']:.2f}% engagement

**Archetype Distribution:**
{chr(10).join([f"- {archetype}: {sum(1 for i in influencers if i['archetype'] == archetype)} creators" for archetype in set([i['archetype'] for i in influencers])])}

**Loyalty Analysis:**
- HIGH Loyalty: {sum(1 for i in influencers if i['loyalty'] == 'HIGH')} creators
- MEDIUM Loyalty: {sum(1 for i in influencers if i['loyalty'] == 'MEDIUM')} creators
- LOW Loyalty: {sum(1 for i in influencers if i['loyalty'] == 'LOW')} creators

---

**Download the CSV for full data including contact links and recent videos**
"""

        # Deduct credits
        new_credits = user['credits_remaining'] - 10
        supabase.table('users').update({
            'credits_remaining': new_credits,
            'last_active': datetime.utcnow().isoformat()
        }).eq('access_token', token).execute()

        # Log usage
        try:
            supabase.table('usage_log').insert({
                'user_id': user['id'],
                'action': 'youtube_influencer_scout',
                'credits_used': 10,
                'credits_remaining': new_credits
            }).execute()
        except:
            pass

        logger.info(f"✅ Influencer Scout complete: {len(influencers)} influencers found")

        return jsonify({
            'report': report,
            'csv_data': csv_data,
            'credits_remaining': new_credits,
            'stats': {
                'influencers_found': len(influencers),
                'high_loyalty': sum(1 for i in influencers if i['loyalty'] == 'HIGH'),
                'avg_engagement': round(sum([i['engagement_rate'] for i in influencers]) / len(influencers), 2) if influencers else 0
            }
        })

    except Exception as e:
        logger.error(f"Influencer Scout Error: {e}")
        return jsonify({'error': str(e)}), 500

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# MODE 3: PAIN POINT MINER
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

@app.route('/youtube-pain-point-miner', methods=['POST'])
def youtube_pain_point_miner():
    try:
        data = request.json
        token = data.get('token')
        youtube_api_key = data.get('api_key')
        product = data.get('product', '')
        comment_volume = data.get('comment_volume', 500)

        # Validation
        if not token or not youtube_api_key or not product:
            return jsonify({'error': 'Missing required fields'}), 400

        if comment_volume < 100 or comment_volume > 2000:
            return jsonify({'error': 'Comment volume must be between 100 and 2000'}), 400

        # Auth Check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]

        # Credits check
        if user['credits_remaining'] < 25:
            return jsonify({'error': 'Insufficient credits. Pain Point Miner requires 25 credits.'}), 402

        # Validate YouTube API key
        try:
            youtube = build('youtube', 'v3', developerKey=youtube_api_key)
            youtube.search().list(part='id', q='test', maxResults=1).execute()
        except HttpError as e:
            if e.resp.status == 400:
                return jsonify({'error': 'Invalid YouTube API key'}), 400
            elif e.resp.status == 403:
                return jsonify({'error': 'YouTube API quota exceeded'}), 403
            else:
                return jsonify({'error': f'YouTube API error: {str(e)}'}), 500

        logger.info(f"Pain Point Miner started for {user['email']} - Product: {product}, Volume: {comment_volume}")

        # Step 1: Search for videos about the product
        search_response = youtube.search().list(
            q=product,
            part='id,snippet',
            type='video',
            order='relevance',
            maxResults=20
        ).execute()

        video_ids = [item['id']['videoId'] for item in search_response.get('items', [])]

        if not video_ids:
            return jsonify({'error': 'No videos found for this product'}), 400

        # Step 2: Scrape comments from videos
        complaint_keywords = ['wish', 'hate', 'problem', 'bug', 'expensive', 'slow', 'why', 'alternative', 'sucks', 
                             'bad', 'terrible', 'issue', 'broken', 'fix', 'disappointing', 'frustrating', 'annoying']

        all_comments = []
        target_per_video = comment_volume // len(video_ids)

        for video_id in video_ids:
            try:
                comments_response = youtube.commentThreads().list(
                    part='snippet',
                    videoId=video_id,
                    maxResults=min(target_per_video, 100),
                    order='relevance',
                    textFormat='plainText'
                ).execute()

                for item in comments_response.get('items', []):
                    comment = item['snippet']['topLevelComment']['snippet']
                    comment_text = comment['textDisplay']

                    # Filter: Must be > 4 words and contain complaint keyword
                    word_count = len(comment_text.split())
                    if word_count > 4 and any(keyword in comment_text.lower() for keyword in complaint_keywords):
                        all_comments.append({
                            'text': comment_text,
                            'likes': comment['likeCount'],
                            'video_id': video_id,
                            'video_title': ''  # Will fill later
                        })

                if len(all_comments) >= comment_volume:
                    break

            except:
                continue

        # Get video titles
        if video_ids:
            videos_response = youtube.videos().list(
                id=','.join(video_ids),
                part='snippet'
            ).execute()

            video_titles = {}
            for video in videos_response.get('items', []):
                video_titles[video['id']] = video['snippet']['title']

            # Fill in video titles
            for comment in all_comments:
                comment['video_title'] = video_titles.get(comment['video_id'], 'Unknown')

        if len(all_comments) < 10:
            return jsonify({'error': 'Not enough complaint comments found. Try a different product or increase volume.'}), 400

        # Sort by likes
        all_comments.sort(key=lambda x: x['likes'], reverse=True)

        # Step 3: AI Analysis - Extract pain points
        sample_comments = all_comments[:min(200, len(all_comments))]  # Send top 200 to AI

        try:
            pain_point_response = openai.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{
                    "role": "user",
                    "content": f"""You are a Product Manager analyzing user complaints about '{product}'.

Analyze these user complaints and identify the Top 3 Recurring Pain Points.

For each pain point:
- Category name (3-5 words)
- Severity (High/Medium/Low)
- Frequency (how many comments mention it)
- A verbatim quote as evidence (include likes count)
- Feature opportunity to solve it

Comments:
{chr(10).join([str(i+1) + '. "' + c['text'][:200] + '" (' + str(c['likes']) + ' likes)' for i, c in enumerate(sample_comments[:100])])}

Return valid JSON: {{
  "pain_points": [
    {{
      "category": "...",
      "severity": "High/Medium/Low",
      "frequency": X,
      "evidence_quote": "...",
      "evidence_likes": X,
      "feature_opportunity": "...",
      "solution_suggestion": "..."
    }}
  ]
}}"""
                }],
                temperature=0.7,
                max_tokens=2000
            )

            import json
            pain_data = json.loads(pain_point_response.choices[0].message.content)
            pain_points = pain_data.get('pain_points', [])
        except Exception as e:
            logger.error(f"AI pain point analysis failed: {e}")
            pain_points = []

        # Build CSV data
        csv_data = []
        for comment in all_comments:
            csv_data.append({
                'Comment_Text': comment['text'],
                'Likes': comment['likes'],
                'Video_Title': comment['video_title'],
                'Video_URL': f"https://youtube.com/watch?v={comment['video_id']}"
            })

        # Generate report
        report = f"""# 🧠 PAIN POINT MINER REPORT
## {product}

**Comments Analyzed:** {len(all_comments)}
**Pain Points Identified:** {len(pain_points)}

---

## 🔴 TOP PAIN POINTS

{chr(10).join([f'''### {i+1}. {pain['category']}

**Severity:** {pain['severity']}  
**Frequency:** {pain['frequency']} mentions  

🗣️ **Evidence:**  
> "{pain['evidence_quote']}"  
> — ({pain['evidence_likes']} 👍)

💡 **Feature Opportunity:**  
{pain['feature_opportunity']}

🛠️ **Solution Suggestion:**  
{pain['solution_suggestion']}

---
''' for i, pain in enumerate(pain_points)])}

## 📊 COMMENT INSIGHTS

**Top Complaints by Engagement:**

| Quote | Likes | Video |
|-------|-------|-------|
{chr(10).join([f"| {c['text'][:60]}... | {c['likes']} | {c['video_title'][:40]}... |" for c in all_comments[:10]])}

**Analysis Summary:**
- Total complaint comments: {len(all_comments)}
- Average likes per complaint: {sum([c['likes'] for c in all_comments]) / len(all_comments):.1f}
- Most mentioned keywords: {', '.join(set([word for c in all_comments for word in c['text'].lower().split() if word in complaint_keywords])[:10])}

---

## 💎 OPPORTUNITIES

Based on the pain points identified, here are strategic opportunities:

{chr(10).join([f"- **{pain['category']}**: {pain['feature_opportunity']}" for pain in pain_points])}

---

**Download the CSV for all {len(all_comments)} complaint comments with full context**
"""

        # Deduct credits
        new_credits = user['credits_remaining'] - 25
        supabase.table('users').update({
            'credits_remaining': new_credits,
            'last_active': datetime.utcnow().isoformat()
        }).eq('access_token', token).execute()

        # Log usage
        try:
            supabase.table('usage_log').insert({
                'user_id': user['id'],
                'action': 'youtube_pain_point_miner',
                'credits_used': 25,
                'credits_remaining': new_credits
            }).execute()
        except:
            pass

        logger.info(f"✅ Pain Point Miner complete: {len(all_comments)} complaints, {len(pain_points)} pain points")

        return jsonify({
            'report': report,
            'csv_data': csv_data,
            'credits_remaining': new_credits,
            'stats': {
                'comments_analyzed': len(all_comments),
                'pain_points_found': len(pain_points),
                'avg_likes': round(sum([c['likes'] for c in all_comments]) / len(all_comments), 1) if all_comments else 0
            }
        })

    except Exception as e:
        logger.error(f"Pain Point Miner Error: {e}")
        return jsonify({'error': str(e)}), 500

# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# MODE 4: MONETIZATION SPY
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

@app.route('/youtube-monetization-spy', methods=['POST'])
def youtube_monetization_spy():
    try:
        data = request.json
        token = data.get('token')
        youtube_api_key = data.get('api_key')
        niche = data.get('niche', '')

        # Validation
        if not token or not youtube_api_key or not niche:
            return jsonify({'error': 'Missing required fields'}), 400

        # Auth Check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        user = user_result.data[0]

        # Credits check
        if user['credits_remaining'] < 5:
            return jsonify({'error': 'Insufficient credits. Monetization Spy requires 5 credits.'}), 402

        # Validate YouTube API key
        try:
            youtube = build('youtube', 'v3', developerKey=youtube_api_key)
            youtube.search().list(part='id', q='test', maxResults=1).execute()
        except HttpError as e:
            if e.resp.status == 400:
                return jsonify({'error': 'Invalid YouTube API key'}), 400
            elif e.resp.status == 403:
                return jsonify({'error': 'YouTube API quota exceeded'}), 403
            else:
                return jsonify({'error': f'YouTube API error: {str(e)}'}), 500

        logger.info(f"Monetization Spy started for {user['email']} - Niche: {niche}")

        # Step 1: Search for popular videos in niche
        search_response = youtube.search().list(
            q=niche,
            part='id,snippet',
            type='video',
            order='viewCount',
            maxResults=50
        ).execute()

        video_ids = [item['id']['videoId'] for item in search_response.get('items', [])]

        if not video_ids:
            return jsonify({'error': 'No videos found for this niche'}), 400

        # Step 2: Get video descriptions to extract URLs
        videos_response = youtube.videos().list(
            id=','.join(video_ids),
            part='snippet'
        ).execute()

        # Extract URLs and sponsor mentions
        sponsor_data = {}
        coupon_codes = {}

        url_pattern = re.compile(r'http[s]?://(?:[a-zA-Z]|[0-9]|[$-_@.&+]|[!*\\(\\),]|(?:%[0-9a-fA-F][0-9a-fA-F]))+')
        sponsor_keywords = ['sponsored by', 'use code', 'discount', 'promo', 'affiliate', 'link in bio', 'check out', 'get 20%', 'save']

        for video in videos_response.get('items', []):
            description = video['snippet'].get('description', '')
            title = video['snippet']['title']
            video_id = video['id']

            # Extract URLs
            urls = url_pattern.findall(description)

            # Check for sponsor keywords
            has_sponsor = any(keyword in description.lower() for keyword in sponsor_keywords)

            # Extract domain from URLs
            for url in urls:
                try:
                    from urllib.parse import urlparse
                    domain = urlparse(url).netloc
                    # Remove www.
                    domain = domain.replace('www.', '')

                    if domain:
                        if domain not in sponsor_data:
                            sponsor_data[domain] = {
                                'count': 0,
                                'videos': [],
                                'has_coupon': False,
                                'sample_urls': []
                            }

                        sponsor_data[domain]['count'] += 1
                        sponsor_data[domain]['videos'].append(title)
                        sponsor_data[domain]['sample_urls'].append(url)

                        # Check for coupon codes
                        if has_sponsor or 'code' in description.lower():
                            sponsor_data[domain]['has_coupon'] = True
                except:
                    continue

        # Filter out common non-sponsor domains
        exclude_domains = ['youtube.com', 'youtu.be', 'google.com', 'bit.ly', 'twitter.com', 'instagram.com', 'facebook.com']
        sponsor_data = {k: v for k, v in sponsor_data.items() if k not in exclude_domains and v['count'] >= 2}

        if not sponsor_data:
            return jsonify({'error': 'No sponsor patterns found in this niche'}), 400

        # Sort by frequency
        sorted_sponsors = sorted(sponsor_data.items(), key=lambda x: x[1]['count'], reverse=True)

        # Step 3: Categorize brands using AI
        top_domains = [domain for domain, _ in sorted_sponsors[:20]]

        try:
            category_response = openai.chat.completions.create(
                model="gpt-4o-mini",
                messages=[{
                    "role": "user",
                    "content": f"""Categorize these brands/domains into industries.

Common industries: VPN, Supplements, EdTech, SaaS Tools, Hosting, E-commerce, Courses, Gaming, Finance

Domains:
{chr(10).join([f"{i+1}. {d}" for i, d in enumerate(top_domains)])}

Return valid JSON: {{
  "categorized": [
    {{
      "domain": "...",
      "industry": "...",
      "sponsor_type": "Affiliate/Direct/Course"
    }}
  ]
}}"""
                }],
                temperature=0.5,
                max_tokens=1000
            )

            import json
            category_data = json.loads(category_response.choices[0].message.content)
            categories = {item['domain']: item for item in category_data.get('categorized', [])}
        except Exception as e:
            logger.error(f"AI categorization failed: {e}")
            categories = {}

        # Build CSV data
        csv_data = []
        for domain, data in sorted_sponsors:
            category_info = categories.get(domain, {'industry': 'Unknown', 'sponsor_type': 'Unknown'})

            csv_data.append({
                'Brand_Domain': domain,
                'Frequency': data['count'],
                'Industry_Category': category_info.get('industry', 'Unknown'),
                'Sponsor_Type': category_info.get('sponsor_type', 'Unknown'),
                'Has_Coupon': 'Yes' if data['has_coupon'] else 'No',
                'Video_Titles': '; '.join(data['videos'][:3]),
                'Sample_URLs': '; '.join(data['sample_urls'][:2])
            })

        # Generate report
        # Group by industry
        industry_groups = {}
        for item in csv_data:
            industry = item['Industry_Category']
            if industry not in industry_groups:
                industry_groups[industry] = []
            industry_groups[industry].append(item)

        report = f"""# 💰 MONETIZATION SPY REPORT
## {niche}

**Videos Analyzed:** {len(video_ids)}
**Brands Found:** {len(sponsor_data)}
**Industries:** {len(industry_groups)}

---

## 📊 SPONSOR LEADERBOARD

**Top Brands by Frequency:**

| Rank | Brand | Appearances | Industry | Has Coupon |
|------|-------|-------------|----------|------------|
{chr(10).join([f"| {i+1} | {item['Brand_Domain'][:40]} | {item['Frequency']} | {item['Industry_Category']} | {item['Has_Coupon']} |" for i, item in enumerate(csv_data[:15])])}

---

## 🏭 INDUSTRY BREAKDOWN

{chr(10).join([f'''### {industry}
**Brands:** {len(brands)}
**Total Appearances:** {sum([b['Frequency'] for b in brands])}
**Top Brand:** {brands[0]['Brand_Domain']} ({brands[0]['Frequency']} videos)

''' for industry, brands in sorted(industry_groups.items(), key=lambda x: sum([b['Frequency'] for b in x[1]]), reverse=True)])}

---

## 💳 AFFILIATE INSIGHTS

**Coupon Code Analysis:**
- Brands with coupons: {sum(1 for item in csv_data if item['Has_Coupon'] == 'Yes')}
- Without coupons: {sum(1 for item in csv_data if item['Has_Coupon'] == 'No')}

**Top Affiliate Categories:**
{chr(10).join([f"- {industry}: {sum([b['Frequency'] for b in brands])} total appearances" for industry, brands in sorted(industry_groups.items(), key=lambda x: sum([b['Frequency'] for b in x[1]]), reverse=True)[:5]])}

**Most Aggressive Sponsors:**
{chr(10).join([f"{i+1}. **{item['Brand_Domain']}** - {item['Frequency']} videos ({item['Industry_Category']})" for i, item in enumerate(csv_data[:5])])}

---

## 🎯 MONETIZATION OPPORTUNITIES

Based on sponsor patterns in this niche:

{chr(10).join([f"- **{industry}** products are heavily sponsored ({sum([b['Frequency'] for b in brands])} placements)" for industry, brands in list(industry_groups.items())[:3]])}

**Recommendation:** Focus on {list(industry_groups.keys())[0] if industry_groups else 'N/A'} affiliate programs for highest ROI in this niche.

---

**Download the CSV for complete sponsor data including URLs and video titles**
"""

        # Deduct credits
        new_credits = user['credits_remaining'] - 5
        supabase.table('users').update({
            'credits_remaining': new_credits,
            'last_active': datetime.utcnow().isoformat()
        }).eq('access_token', token).execute()

        # Log usage
        try:
            supabase.table('usage_log').insert({
                'user_id': user['id'],
                'action': 'youtube_monetization_spy',
                'credits_used': 5,
                'credits_remaining': new_credits
            }).execute()
        except:
            pass

        logger.info(f"✅ Monetization Spy complete: {len(sponsor_data)} sponsors found")

        return jsonify({
            'report': report,
            'csv_data': csv_data,
            'credits_remaining': new_credits,
            'stats': {
                'videos_analyzed': len(video_ids),
                'brands_found': len(sponsor_data),
                'industries_found': len(industry_groups)
            }
        })

    except Exception as e:
        logger.error(f"Monetization Spy Error: {e}")
        return jsonify({'error': str(e)}), 500

if __name__ == '__main__':
    app.run(host='0.0.0.0', port=5000)