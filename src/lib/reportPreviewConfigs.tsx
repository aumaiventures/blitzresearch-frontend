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
          {previewJson.top_issues && previewJson.top_issues.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Top Issue Categories</h4>
              <div className="space-y-2">
                {previewJson.top_issues.slice(0, 3).map((issue, idx) => (
                  <div key={idx} className="text-sm text-gray-600">
                    • {issue.label}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      ),
    },
    {
      id: 'top-issues',
      title: 'Top Issue Clusters',
      previewSection: true,
      renderPreview: (previewJson) => (
        <div className="space-y-3">
          {previewJson.top_issues?.slice(0, 3).map((issue, idx) => (
            <div key={idx} className="p-3 bg-gray-50 rounded border border-gray-200">
              <div className="text-sm font-semibold text-gray-900">{issue.label}</div>
            </div>
          ))}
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
          <div>
            <h4 className="text-sm font-semibold text-gray-700 mb-2">Total Reviews Analyzed</h4>
            <p className="text-sm text-gray-900 font-semibold">{previewJson.count.toLocaleString()}</p>
          </div>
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
            <p className="text-sm text-gray-600">
              Analyzed {previewJson.count} videos and {previewJson.comment_count || 0} comments to identify emerging trends.
            </p>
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
          {previewJson.top_issues && previewJson.top_issues.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Top Pain Points</h4>
              <div className="space-y-2">
                {previewJson.top_issues.slice(0, 3).map((issue, idx) => (
                  <div key={idx} className="text-sm text-gray-600">
                    • {issue.label}
                  </div>
                ))}
              </div>
            </div>
          )}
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
          {previewJson.top_keywords && previewJson.top_keywords.length > 0 && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Content Themes</h4>
              <div className="flex flex-wrap gap-2">
                {previewJson.top_keywords.slice(0, 5).map((keyword, idx) => (
                  <span key={idx} className="px-2 py-1 bg-purple-100 text-purple-800 rounded text-xs">
                    {keyword}
                  </span>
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
          {previewJson.avg_rating && (
            <div>
              <h4 className="text-sm font-semibold text-gray-700 mb-2">Average Rating</h4>
              <p className="text-sm text-gray-900 font-semibold">{previewJson.avg_rating.toFixed(1)}★</p>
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

