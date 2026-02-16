import React from 'react'
import type { ReportType } from '@/lib/credits'
import type { PreviewJson } from '@/lib/previewUtils'

interface SectionConfig {
  id: string
  title: string
  previewSection?: boolean
  renderPreview?: (previewJson: PreviewJson, context?: any) => React.ReactNode
}

interface ToolConfig {
  toolName: string
  reportType: ReportType
  sections: SectionConfig[]
}

function PreviewSignals({ signals }: { signals?: string[] }) {
  if (!signals || signals.length === 0) return null
  return (
    <div>
      <h4 className="text-sm font-semibold text-gray-700 mb-2">Key Signals</h4>
      <ul className="list-disc list-inside text-sm text-gray-700 space-y-1">
        {signals.slice(0, 4).map((s, idx) => (
          <li key={idx}>{s}</li>
        ))}
      </ul>
    </div>
  )
}

function PreviewKeywordChips({ keywords, color }: { keywords?: string[]; color: 'blue' | 'purple' | 'red' }) {
  if (!keywords || keywords.length === 0) return null
  const cls =
    color === 'purple'
      ? 'bg-purple-100 text-purple-800'
      : color === 'red'
        ? 'bg-red-100 text-red-800'
        : 'bg-blue-100 text-blue-800'
  return (
    <div>
      <h4 className="text-sm font-semibold text-gray-700 mb-2">Recurring Keywords</h4>
      <div className="flex flex-wrap gap-2">
        {keywords.slice(0, 6).map((k, idx) => (
          <span key={idx} className={`px-2 py-1 rounded text-xs ${cls}`}>
            {k}
          </span>
        ))}
      </div>
    </div>
  )
}

function PreviewQuotes({ quotes, title }: { quotes?: Array<{ text: string; rating?: number }>; title: string }) {
  if (!quotes || quotes.length === 0) return null
  return (
    <div>
      <h4 className="text-sm font-semibold text-gray-700 mb-2">{title}</h4>
      <div className="space-y-2">
        {quotes.slice(0, 2).map((q, idx) => (
          <div key={idx} className="p-3 bg-white border border-gray-200 rounded">
            <p className="text-sm text-gray-700 italic">“{q.text}”</p>
            {q.rating !== undefined && q.rating !== null && (
              <div className="text-xs text-gray-500 mt-1">{q.rating}★</div>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}

// Health Check sections
export const healthCheckConfig: ToolConfig = {
  toolName: 'Health Check',
  reportType: 'STANDARD',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson, context) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Overview</h4>
            <p className="text-sm text-gray-600">
              Analyzed {previewJson.count.toLocaleString()} reviews for {context?.appTitle || 'the app'}. 
              Overall sentiment shows a {Object.entries(previewJson.ratings_distribution || {})
                .sort((a, b) => b[1] - a[1])[0]?.[1] > (previewJson.count * 0.4) ? 'positive' : 'mixed'} 
              {' '}user experience.
            </p>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Rating Distribution</h4>
            <div className="flex gap-2">
              {Object.entries(previewJson.ratings_distribution || {}).map(([rating, count]) => (
                <div key={rating} className="flex-1 bg-gray-100 rounded p-2 text-center">
                  <div className="text-xs text-gray-600">{rating}★</div>
                  <div className="text-sm font-semibold text-gray-900">{count}</div>
                </div>
              ))}
            </div>
          </div>
          <PreviewKeywordChips keywords={previewJson.top_keywords} color="blue" />
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Sample Insights</h4>
            <div className="space-y-2">
              {previewJson.sample_quotes?.slice(0, 2).map((quote, idx) => (
                <div key={idx} className="text-sm text-gray-600 italic border-l-2 border-gray-300 pl-3">
                  "{quote.text}"
                  {quote.rating && <span className="text-xs text-gray-500 ml-2">— {quote.rating}★</span>}
                </div>
              ))}
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'sentiment-breakdown',
      title: 'Sentiment Breakdown',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-3">Overall Sentiment</h4>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Positive (4-5★)</span>
                <span className="text-sm font-semibold text-gray-900">{previewJson.sentiment_breakdown?.positive_pct || 0}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-green-500 h-2 rounded-full" 
                  style={{ width: `${previewJson.sentiment_breakdown?.positive_pct || 0}%` }}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Neutral (3★)</span>
                <span className="text-sm font-semibold text-gray-900">{previewJson.sentiment_breakdown?.neutral_pct || 0}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-yellow-500 h-2 rounded-full" 
                  style={{ width: `${previewJson.sentiment_breakdown?.neutral_pct || 0}%` }}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Negative (1-2★)</span>
                <span className="text-sm font-semibold text-gray-900">{previewJson.sentiment_breakdown?.negative_pct || 0}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-red-500 h-2 rounded-full" 
                  style={{ width: `${previewJson.sentiment_breakdown?.negative_pct || 0}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'feature-requests',
      title: 'Feature Requests',
      previewSection: false,
    },
    {
      id: 'top-themes',
      title: 'Top Themes',
      previewSection: false,
    },
    {
      id: 'recommendations',
      title: 'Recommendations',
      previewSection: false,
    },
  ],
}

// Bug Hunter sections
export const bugHunterConfig: ToolConfig = {
  toolName: 'Bug Hunter',
  reportType: 'QUICK',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson, context) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Overview</h4>
            <p className="text-sm text-gray-600">
              Analyzed {previewJson.count.toLocaleString()} reviews to identify critical bugs and issues.
            </p>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          <PreviewKeywordChips keywords={previewJson.top_keywords} color="red" />
          <PreviewQuotes quotes={previewJson.sample_quotes} title="Sample User Complaints" />
        </div>
      ),
    },
    {
      id: 'detailed-analysis',
      title: 'Detailed Issue Analysis',
      previewSection: false,
    },
    {
      id: 'recommendations',
      title: 'Fix Recommendations',
      previewSection: false,
    },
  ],
}

// Before-After sections
export const beforeAfterConfig: ToolConfig = {
  toolName: 'Before–After Analysis',
  reportType: 'DEEP',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Change Summary</h4>
            <p className="text-sm text-gray-600">
              {previewJson.change_summary || 'Comparing sentiment and themes before vs after the update.'}
            </p>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          {(previewJson.before_sample_quotes || previewJson.after_sample_quotes) && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <PreviewQuotes quotes={previewJson.before_sample_quotes} title="Before (sample)" />
              <PreviewQuotes quotes={previewJson.after_sample_quotes} title="After (sample)" />
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'sentiment-comparison',
      title: 'Sentiment Comparison',
      previewSection: false,
    },
    {
      id: 'theme-changes',
      title: 'Theme Changes',
      previewSection: false,
    },
    {
      id: 'impact-analysis',
      title: 'Impact Analysis',
      previewSection: false,
    },
  ],
}

// App Comparator sections
export const appComparatorConfig: ToolConfig = {
  toolName: 'App Comparator',
  reportType: 'DEEP',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Comparison Overview</h4>
            <p className="text-sm text-gray-600">
              Comparing {previewJson.count} apps to identify positioning differences and gaps.
            </p>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          {previewJson.app_ratings && Array.isArray(previewJson.app_ratings) && previewJson.app_ratings.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Avg rating snapshot</h4>
              <div className="space-y-2">
                {[...previewJson.app_ratings]
                  .sort((a: any, b: any) => (b.rating || 0) - (a.rating || 0))
                  .slice(0, 3)
                  .map((a: any, idx: number) => (
                    <div key={idx} className="flex items-center justify-between bg-gray-50 border border-gray-200 rounded p-2">
                      <div className="text-sm text-gray-900 font-medium">{a.name}</div>
                      <div className="text-sm text-gray-700">
                        {(a.rating || 0).toFixed(2)}★{a.review_count ? ` · ${a.review_count} reviews` : ''}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'positioning-analysis',
      title: 'Positioning Analysis',
      previewSection: false,
    },
    {
      id: 'strength-gaps',
      title: 'Strengths & Gaps',
      previewSection: false,
    },
    {
      id: 'recommendations',
      title: 'Recommendations',
      previewSection: false,
    },
  ],
}

// Trend Spotter sections
export const trendSpotterConfig: ToolConfig = {
  toolName: 'Trend Spotter',
  reportType: 'QUICK',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Trend Overview</h4>
            <div className="space-y-2 text-sm text-gray-700">
              <p>
                We pulled <span className="font-semibold text-gray-900">{previewJson.count}</span> high-performing videos and scanned{' '}
                <span className="font-semibold text-gray-900">{(previewJson.comment_count || 0).toLocaleString()}</span> comments.
              </p>
              <p className="text-gray-600">
                Here’s a quick snapshot of what’s gaining momentum (preview is free; full report adds deeper pattern analysis + recommendations).
              </p>
            </div>
          </div>
          {previewJson.top_keywords && previewJson.top_keywords.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Emerging Keywords</h4>
              <div className="flex flex-wrap gap-2">
                {previewJson.top_keywords.slice(0, 5).map((keyword, idx) => (
                  <span key={idx} className="px-2 py-1 bg-blue-100 text-blue-800 rounded text-xs">
                    {keyword}
                  </span>
                ))}
              </div>
            </div>
          )}
          {previewJson.top_videos && previewJson.top_videos.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Top Videos (by views)</h4>
              <div className="space-y-2">
                {previewJson.top_videos.slice(0, 3).map((v: any, idx: number) => (
                  <div key={idx} className="p-3 bg-gray-50 border border-gray-200 rounded">
                    <div className="text-sm font-semibold text-gray-900">{v.title}</div>
                    <div className="text-xs text-gray-600 mt-1">
                      {(v.views || 0).toLocaleString()} views{v.channel ? ` · ${v.channel}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {previewJson.sample_quotes && previewJson.sample_quotes.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">What people are saying (sample)</h4>
              <div className="space-y-2">
                {previewJson.sample_quotes.slice(0, 2).map((q: any, idx: number) => (
                  <div key={idx} className="p-3 bg-white border border-gray-200 rounded">
                    <p className="text-sm text-gray-700 italic">“{q.text}”</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'trend-analysis',
      title: 'Trend Analysis',
      previewSection: false,
    },
    {
      id: 'content-patterns',
      title: 'Content Patterns',
      previewSection: false,
    },
    {
      id: 'recommendations',
      title: 'Recommendations',
      previewSection: false,
    },
  ],
}

// Pain Point Miner sections
export const painPointMinerConfig: ToolConfig = {
  toolName: 'Pain Point Miner',
  reportType: 'DEEP',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Pain Point Overview</h4>
            <p className="text-sm text-gray-600">
              Analyzed {previewJson.count.toLocaleString()} comments to extract user pain points and complaints.
            </p>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          <PreviewKeywordChips keywords={previewJson.top_keywords} color="red" />
          <PreviewQuotes quotes={previewJson.sample_quotes} title="Sample User Complaints" />
        </div>
      ),
    },
    {
      id: 'sentiment-breakdown',
      title: 'Sentiment Breakdown',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-3">Overall Sentiment</h4>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Positive</span>
                <span className="text-sm font-semibold text-gray-900">{previewJson.sentiment_breakdown?.positive_pct || 0}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-green-500 h-2 rounded-full" 
                  style={{ width: `${previewJson.sentiment_breakdown?.positive_pct || 0}%` }}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Neutral</span>
                <span className="text-sm font-semibold text-gray-900">{previewJson.sentiment_breakdown?.neutral_pct || 0}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-yellow-500 h-2 rounded-full" 
                  style={{ width: `${previewJson.sentiment_breakdown?.neutral_pct || 0}%` }}
                />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-600">Negative</span>
                <span className="text-sm font-semibold text-gray-900">{previewJson.sentiment_breakdown?.negative_pct || 0}%</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div 
                  className="bg-red-500 h-2 rounded-full" 
                  style={{ width: `${previewJson.sentiment_breakdown?.negative_pct || 0}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      ),
    },
    {
      id: 'pain-points',
      title: 'Detailed Pain Points',
      previewSection: false,
    },
    {
      id: 'recommendations',
      title: 'Recommendations',
      previewSection: false,
    },
  ],
}

// Content DNA Mapper sections
export const contentDNAConfig: ToolConfig = {
  toolName: 'Content DNA Mapper',
  reportType: 'STANDARD',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Content Overview</h4>
            <p className="text-sm text-gray-600">
              Analyzed {previewJson.count} videos to map content DNA and strategy patterns.
            </p>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          <PreviewKeywordChips keywords={previewJson.top_keywords} color="purple" />
          {previewJson.sample_titles && Array.isArray(previewJson.sample_titles) && previewJson.sample_titles.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Example titles</h4>
              <div className="space-y-2">
                {previewJson.sample_titles.slice(0, 3).map((t: string, idx: number) => (
                  <div key={idx} className="p-2 bg-gray-50 border border-gray-200 rounded text-sm text-gray-800">
                    {t}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'content-strategy',
      title: 'Content Strategy',
      previewSection: false,
    },
    {
      id: 'format-analysis',
      title: 'Format Analysis',
      previewSection: false,
    },
    {
      id: 'recommendations',
      title: 'Recommendations',
      previewSection: false,
    },
  ],
}

// Format Miner sections
export const formatMinerConfig: ToolConfig = {
  toolName: 'Format Miner',
  reportType: 'QUICK',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson, context) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Format Overview</h4>
            <div className="space-y-2 text-sm text-gray-700">
              <p>
                We analyzed <span className="font-semibold text-gray-900">{previewJson.count}</span> videos{' '}
                {previewJson.mode === 'topic' ? 'in this niche' : 'from this creator'} to identify winning formats.
              </p>
              <p className="text-gray-600">
                Here's what's working (preview is free; full report reveals format patterns, hooks, title styles, and thumbnail strategies).
              </p>
            </div>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          {previewJson.top_keywords && previewJson.top_keywords.length > 0 && (
            <PreviewKeywordChips keywords={previewJson.top_keywords} color="blue" />
          )}
          {previewJson.top_videos && Array.isArray(previewJson.top_videos) && previewJson.top_videos.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Top Performing Videos</h4>
              <div className="space-y-2">
                {previewJson.top_videos.slice(0, 3).map((v: any, idx: number) => (
                  <div key={idx} className="p-3 bg-gray-50 border border-gray-200 rounded">
                    <div className="text-sm font-semibold text-gray-900">{v.title}</div>
                    <div className="text-xs text-gray-600 mt-1">
                      {(v.views || 0).toLocaleString()} views{v.likes ? ` · ${v.likes.toLocaleString()} likes` : ''}
                      {v.channel ? ` · ${v.channel}` : ''}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
          {previewJson.top_creators && Array.isArray(previewJson.top_creators) && previewJson.top_creators.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Top Creators</h4>
              <div className="space-y-2">
                {previewJson.top_creators.slice(0, 3).map((c: any, idx: number) => (
                  <div key={idx} className="p-2 bg-purple-50 border border-purple-200 rounded">
                    <div className="text-sm font-semibold text-gray-900">{c.name}</div>
                    {c.subscribers > 0 && (
                      <div className="text-xs text-gray-600 mt-1">
                        {(c.subscribers || 0).toLocaleString()} subscribers{c.video_count ? ` · ${c.video_count} videos` : ''}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'top-formats',
      title: 'Top Formats',
      previewSection: false,
    },
    {
      id: 'winning-hooks',
      title: 'Winning Hooks',
      previewSection: false,
    },
    {
      id: 'title-styles',
      title: 'Title Styles',
      previewSection: false,
    },
    {
      id: 'length-patterns',
      title: 'Length Patterns',
      previewSection: false,
    },
    {
      id: 'thumbnail-patterns',
      title: 'Thumbnail Patterns',
      previewSection: false,
    },
    {
      id: 'trending-videos',
      title: 'Trending Videos',
      previewSection: false,
    },
    {
      id: 'trending-creators',
      title: 'Trending Creators',
      previewSection: false,
    },
  ],
}

// Audience Signal Miner sections
export const audienceSignalMinerConfig: ToolConfig = {
  toolName: 'Audience Signal Miner',
  reportType: 'QUICK',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Audience Signal Overview</h4>
            <div className="space-y-2 text-sm text-gray-700">
              <p>
                We analyzed <span className="font-semibold text-gray-900">{previewJson.count?.toLocaleString() || 0}</span> comments
                {previewJson.videos_scanned ? ` from ${previewJson.videos_scanned} videos` : ''} to extract what viewers want and complain about.
              </p>
              <p className="text-gray-600">
                Preview shows real comment snippets. Full report groups signals into pain points, FAQs, sentiment clusters, and recommendations.
              </p>
            </div>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          {previewJson.sentiment_breakdown && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Sentiment Breakdown</h4>
              <div className="flex gap-4 text-sm">
                <div className="flex-1 bg-red-50 border border-red-200 rounded p-3 text-center">
                  <div className="text-xs text-red-600">Negative</div>
                  <div className="text-lg font-semibold text-red-900">{previewJson.sentiment_breakdown.negative_pct}%</div>
                </div>
                <div className="flex-1 bg-gray-50 border border-gray-200 rounded p-3 text-center">
                  <div className="text-xs text-gray-600">Neutral</div>
                  <div className="text-lg font-semibold text-gray-900">{previewJson.sentiment_breakdown.neutral_pct}%</div>
                </div>
                <div className="flex-1 bg-green-50 border border-green-200 rounded p-3 text-center">
                  <div className="text-xs text-green-600">Positive</div>
                  <div className="text-lg font-semibold text-green-900">{previewJson.sentiment_breakdown.positive_pct}%</div>
                </div>
              </div>
            </div>
          )}
          {previewJson.top_keywords && previewJson.top_keywords.length > 0 && (
            <PreviewKeywordChips keywords={previewJson.top_keywords} color="red" />
          )}
          {previewJson.sample_quotes && previewJson.sample_quotes.length > 0 && (
            <PreviewQuotes quotes={previewJson.sample_quotes} title="Sample Comments (Pain Points)" />
          )}
          {previewJson.top_liked_comments && Array.isArray(previewJson.top_liked_comments) && previewJson.top_liked_comments.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Most Liked Comments</h4>
              <div className="space-y-2">
                {previewJson.top_liked_comments.slice(0, 2).map((c: any, idx: number) => (
                  <div key={idx} className="p-3 bg-blue-50 border border-blue-200 rounded">
                    <p className="text-sm text-gray-700 italic">"{c.text}"</p>
                    {c.likes > 0 && (
                      <div className="text-xs text-gray-500 mt-1">👍 {c.likes.toLocaleString()} likes</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'top-pain-points',
      title: 'Top Pain Points',
      previewSection: false,
    },
    {
      id: 'faqs',
      title: 'FAQs People Ask',
      previewSection: false,
    },
    {
      id: 'sentiment-clusters',
      title: 'Sentiment Clusters',
      previewSection: false,
    },
    {
      id: 'emerging-topics',
      title: 'Emerging Topics & Phrases',
      previewSection: false,
    },
    {
      id: 'representative-comments',
      title: 'Representative Comments',
      previewSection: false,
    },
  ],
}

// Market Mapper sections
export const marketMapperConfig: ToolConfig = {
  toolName: 'Market Mapper',
  reportType: 'DEEP',
  sections: [
    {
      id: 'executive-summary',
      title: 'Executive Summary',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-4">
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Market Overview</h4>
            <p className="text-sm text-gray-600">
              Analyzed {previewJson.count} places to map market density and white space opportunities.
            </p>
          </div>
          <PreviewSignals signals={previewJson.headline_signals} />
          {previewJson.avg_rating && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Average Rating</h4>
              <p className="text-sm text-gray-900 font-semibold">{previewJson.avg_rating.toFixed(1)}★</p>
            </div>
          )}
          <PreviewKeywordChips keywords={previewJson.top_categories} color="blue" />
          {previewJson.top_places && Array.isArray(previewJson.top_places) && previewJson.top_places.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Top places (by review volume)</h4>
              <div className="space-y-2">
                {previewJson.top_places.slice(0, 3).map((p: any, idx: number) => (
                  <div key={idx} className="flex items-center justify-between bg-gray-50 border border-gray-200 rounded p-2">
                    <div className="text-sm text-gray-900 font-medium">{p.name}</div>
                    <div className="text-xs text-gray-600">
                      {(p.rating || 0).toFixed(1)}★ · {(p.reviews || 0).toLocaleString()} reviews
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'market-density',
      title: 'Market Density Analysis',
      previewSection: false,
    },
    {
      id: 'white-space',
      title: 'White Space Opportunities',
      previewSection: false,
    },
    {
      id: 'recommendations',
      title: 'Recommendations',
      previewSection: false,
    },
  ],
}

