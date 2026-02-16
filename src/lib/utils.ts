import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"
import { marked } from "marked"
// SECURITY: MED-F04 - XSS protection for report rendering
// Install DOMPurify: npm install dompurify @types/dompurify
// @ts-ignore - DOMPurify types may not be available until package is installed
import DOMPurify from 'dompurify'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Converts markdown to HTML and wraps it in the full HTML template structure
 * (matching Streamlit's report format)
 * If the content is already HTML, it will be used as-is
 */
export interface RatingDistribution {
  '1': number
  '2': number
  '3': number
  '4': number
  '5': number
}

export interface ReportHeaderOptions {
  analysisMode?: 'bug_hunter' | 'health_check' | 'before_after' | 'diy'
  // Before–After specific
  beforeReviewsCount?: number
  afterReviewsCount?: number
  sampleTotal?: number
  eventDate?: string
  windowSize?: number
}

export interface SimpleHtmlHeaderOptions {
  badgeTitle: string
  rows: Array<{ label: string; value: string }>
  footerText?: string
}

/**
 * Generic markdown -> styled HTML document wrapper (for YouTube / Maps / non-PlayStore tools).
 * If content is already HTML, returns as-is.
 */
export function markdownToHtmlDocument(
  markdownContent: string,
  title: string,
  header?: SimpleHtmlHeaderOptions
): string {
  const isAlreadyHtml = markdownContent.trim().startsWith('<!DOCTYPE') || markdownContent.trim().startsWith('<html')
  let htmlContent = isAlreadyHtml
    ? markdownContent
    : (marked.parse(markdownContent, { breaks: true, gfm: true }) as string)

  // SECURITY: MED-F04 - Sanitize HTML content to prevent XSS attacks
  // DOMPurify removes dangerous scripts, event handlers, and other XSS vectors
  // For full HTML documents, we sanitize the body content but preserve structure
  if (isAlreadyHtml) {
    // For full HTML documents, sanitize the entire document
    // DOMPurify will preserve safe HTML while removing dangerous content
    try {
      htmlContent = DOMPurify.sanitize(htmlContent, {
        ADD_TAGS: ['iframe'], // Allow iframes for embedded content
        ADD_ATTR: ['allow', 'sandbox'], // Allow iframe attributes
        KEEP_CONTENT: true, // Preserve text content even if tags are removed
      })
    } catch (e) {
      // Fallback if DOMPurify is not available (should not happen in production)
      console.warn('DOMPurify not available, using basic sanitization')
      htmlContent = htmlContent.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    }
    return htmlContent
  }

  // SECURITY: MED-F04 - Sanitize markdown-converted HTML before embedding
  try {
    htmlContent = DOMPurify.sanitize(htmlContent, {
      ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'u', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'ul', 'ol', 'li', 'a', 'code', 'pre', 'blockquote', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'img'],
      ALLOWED_ATTR: ['href', 'src', 'alt', 'title', 'style', 'class'],
      KEEP_CONTENT: true,
    })
  } catch (e) {
    // Fallback if DOMPurify is not available
    console.warn('DOMPurify not available, using basic sanitization')
    htmlContent = htmlContent.replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
  }

  const generatedDate = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  // SECURITY: Sanitize header values to prevent XSS in header HTML
  const sanitizeHeaderValue = (value: string): string => {
    try {
      return DOMPurify.sanitize(value, { ALLOWED_TAGS: [], KEEP_CONTENT: true })
    } catch {
      return value.replace(/[<>]/g, '') // Basic fallback
    }
  }
  
  const headerHtml = header
    ? `
      <div style="background: #f8f9fa; border: 2px solid #3498db; border-radius: 8px; padding: 20px; margin-bottom: 30px; text-align: center;">
        <h3 style="margin: 0 0 15px 0; color: #2c3e50; border: none;">${sanitizeHeaderValue(header.badgeTitle)}</h3>
        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 15px; text-align: left;">
          ${header.rows.map(r => `<div><strong>${sanitizeHeaderValue(r.label)}:</strong> ${sanitizeHeaderValue(r.value)}</div>`).join('')}
          <div><strong>Generated:</strong> ${generatedDate}</div>
          <div style="grid-column: 1 / -1; text-align: center; margin-top: 10px; padding-top: 15px; border-top: 1px solid #dee2e6;"><strong>Powered by BlitzResearch Systems</strong></div>
        </div>
      </div>
    `
    : ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
  <title>${title}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 900px; margin: 0 auto; padding: 40px; background: #f4f4f4; }
    .container { background: white; padding: 60px; border-radius: 8px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); }
    h1 { color: #2c3e50; border-bottom: 3px solid #3498db; padding-bottom: 15px; margin-bottom: 30px; }
    h2 { color: #34495e; border-left: 5px solid #3498db; padding-left: 15px; background: #f8f9fa; padding: 10px; margin-top: 40px; }
    h3 { color: #666; margin-top: 25px; font-weight: 600; }
    li { margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; margin: 15px 0; }
    th { text-align: left; padding: 10px; border-bottom: 2px solid #f1f1f1; background: #fafafa; }
    td { padding: 10px; border-bottom: 1px solid #f9f9f9; vertical-align: top; }
    code { background: #f1f3f5; padding: 2px 6px; border-radius: 4px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    pre code { padding: 15px; display: block; margin: 15px 0; }
    a { color: #3498db; text-decoration: none; }
    a:hover { text-decoration: underline; }
    .footer { margin-top: 50px; text-align: center; color: #888; font-size: 0.8em; border-top: 1px solid #ddd; padding-top: 20px; }
  </style>
</head>
<body>
  <div class="container">
    ${headerHtml}
    ${htmlContent}
    <div class="footer">
      <p><strong>${header?.footerText || 'Professional report generated using BlitzResearch'}</strong></p>
    </div>
  </div>
</body>
</html>`
}

export function markdownToHtmlReport(
  markdownContent: string, 
  appTitle?: string, 
  sampleSize?: number, 
  allTimeRating?: string, 
  totalReviews?: number,
  globalStats?: RatingDistribution,
  sampleStats?: RatingDistribution,
  headerOptions?: ReportHeaderOptions,
  customTitle?: string // For non-PlayStore reports (e.g., Google Maps, YouTube)
): string {
  // Check if content is already HTML (starts with <html> or <!DOCTYPE)
  const isAlreadyHtml = markdownContent.trim().startsWith('<!DOCTYPE') || markdownContent.trim().startsWith('<html')
  
  // Convert markdown to HTML if needed
  // marked.parse() returns a string synchronously
  const htmlContent = isAlreadyHtml 
    ? markdownContent 
    : marked.parse(markdownContent, {
        breaks: true,
        gfm: true,
      }) as string

  // Get current date
  const generatedDate = new Date().toLocaleDateString('en-US', { 
    year: 'numeric', 
    month: 'long', 
    day: 'numeric' 
  })

  // If already HTML, return as-is (backend might have already converted it)
  if (isAlreadyHtml) {
    return htmlContent
  }

  // Prepare chart data if rating distributions are available
  let chartDataScript = ''
  let processedHtmlContent = htmlContent
  
  if (globalStats && sampleStats) {
    // Calculate percentages for both distributions
    const globalTotal = Object.values(globalStats).reduce((a, b) => a + b, 0)
    const sampleTotal = Object.values(sampleStats).reduce((a, b) => a + b, 0)
    
    const globalPercentages = {
      '1': globalTotal > 0 ? (globalStats['1'] / globalTotal * 100).toFixed(1) : '0',
      '2': globalTotal > 0 ? (globalStats['2'] / globalTotal * 100).toFixed(1) : '0',
      '3': globalTotal > 0 ? (globalStats['3'] / globalTotal * 100).toFixed(1) : '0',
      '4': globalTotal > 0 ? (globalStats['4'] / globalTotal * 100).toFixed(1) : '0',
      '5': globalTotal > 0 ? (globalStats['5'] / globalTotal * 100).toFixed(1) : '0',
    }
    
    const samplePercentages = {
      '1': sampleTotal > 0 ? (sampleStats['1'] / sampleTotal * 100).toFixed(1) : '0',
      '2': sampleTotal > 0 ? (sampleStats['2'] / sampleTotal * 100).toFixed(1) : '0',
      '3': sampleTotal > 0 ? (sampleStats['3'] / sampleTotal * 100).toFixed(1) : '0',
      '4': sampleTotal > 0 ? (sampleStats['4'] / sampleTotal * 100).toFixed(1) : '0',
      '5': sampleTotal > 0 ? (sampleStats['5'] / sampleTotal * 100).toFixed(1) : '0',
    }
    
    chartDataScript = `const chartData = {
        global: {
          counts: [${globalStats['1']}, ${globalStats['2']}, ${globalStats['3']}, ${globalStats['4']}, ${globalStats['5']}],
          percentages: [${globalPercentages['1']}, ${globalPercentages['2']}, ${globalPercentages['3']}, ${globalPercentages['4']}, ${globalPercentages['5']}],
          total: ${globalTotal}
        },
        sample: {
          counts: [${sampleStats['1']}, ${sampleStats['2']}, ${sampleStats['3']}, ${sampleStats['4']}, ${sampleStats['5']}],
          percentages: [${samplePercentages['1']}, ${samplePercentages['2']}, ${samplePercentages['3']}, ${samplePercentages['4']}, ${samplePercentages['5']}],
          total: ${sampleTotal}
        }
      };`
    
    // Add a script that will process the HTML after it loads to:
    // 1. Find "RATING DISTRIBUTION ANALYSIS" heading
    // 2. Insert chart right after it
    // 3. Remove text/table versions that follow
    chartDataScript += `
      // Process HTML to insert chart and remove text version
      function processRatingDistributionSection() {
        // Find all h2 elements
        const headings = Array.from(document.querySelectorAll('h2'));
        const ratingHeading = headings.find(h => 
          h.textContent && h.textContent.toUpperCase().includes('RATING DISTRIBUTION ANALYSIS')
        );
        
        if (ratingHeading) {
          // Find the next h2 or h3 heading after this one
          let nextHeading = null;
          let current = ratingHeading.nextElementSibling;
          while (current) {
            if (current.tagName === 'H2' || current.tagName === 'H3') {
              nextHeading = current;
              break;
            }
            current = current.nextElementSibling;
          }
          
          // Remove all content between rating heading and next heading
          // (this removes the text/table version)
          let toRemove = ratingHeading.nextElementSibling;
          while (toRemove && toRemove !== nextHeading) {
            const next = toRemove.nextElementSibling;
            // Check if it's a table or contains "All-Time" or "Recent Sample"
            const text = toRemove.textContent || '';
            if (
              toRemove.tagName === 'TABLE' ||
              text.includes('All-Time Performance') ||
              text.includes('Recent Sample') ||
              text.includes('Average Rating') ||
              (toRemove.tagName === 'DIV' && text.includes('reviews'))
            ) {
              toRemove.remove();
            }
            toRemove = next;
          }
          
          // Insert chart container right after the heading
          const chartContainer = document.createElement('div');
          chartContainer.style.margin = '20px 0';
          chartContainer.innerHTML = \`
            <div style="margin: 15px 0; padding: 20px; background: #fff; border: 1px solid #e9ecef; border-radius: 8px;">
              <canvas id="ratingChart" style="max-height: 400px;"></canvas>
            </div>
          \`;
          ratingHeading.insertAdjacentElement('afterend', chartContainer);
        }
      }`
  }

  // Build the full HTML report structure (matching Streamlit format)
  const isBeforeAfter = headerOptions?.analysisMode === 'before_after'
  const displayEventDate = (() => {
    if (!headerOptions?.eventDate) return null
    const d = new Date(headerOptions.eventDate)
    if (Number.isNaN(d.getTime())) return headerOptions.eventDate
    return d.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })
  })()

  const beforeCount = headerOptions?.beforeReviewsCount
  const afterCount = headerOptions?.afterReviewsCount
  const sampleTotal = headerOptions?.sampleTotal
  const windowSizeDays = headerOptions?.windowSize

  const pageTitle = customTitle
    ? `BlitzResearch Report - ${customTitle}${appTitle ? ` - ${appTitle}` : ''}`
    : isBeforeAfter
    ? `BlitzResearch Report - PLAYSTORE BEFORE-AFTER IMPACT ANALYSIS${appTitle ? ` - ${appTitle}` : ''}`
    : `BlitzResearch Report - ${appTitle || 'App Analysis'}`

  const fullHtml = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <title>${pageTitle}</title>
    <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.0/dist/chart.umd.min.js"></script>
    <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Roboto', 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 900px; margin: 0 auto; padding: 40px; background: #f4f4f4; }
        .container { background: white; padding: 60px; border-radius: 8px; box-shadow: 0 4px 15px rgba(0,0,0,0.1); }
        h1 { color: #2c3e50; border-bottom: 3px solid #3498db; padding-bottom: 15px; margin-bottom: 30px; }
        h2 { color: #34495e; border-left: 5px solid #3498db; padding-left: 15px; background: #f8f9fa; padding: 10px; margin-top: 40px; }
        h3 { color: #666; margin-top: 25px; font-weight: 600; }
        li { margin-bottom: 8px; }
        code { background: #f1f3f5; padding: 15px; display: block; border-radius: 4px; margin: 15px 0; font-family: monospace; }
        .footer { margin-top: 50px; text-align: center; color: #888; font-size: 0.8em; border-top: 1px solid #ddd; padding-top: 20px; }
        table { width: 100%; border-collapse: collapse; margin: 15px 0; }
        th { text-align: left; padding: 10px; border-bottom: 2px solid #f1f1f1; }
        td { padding: 10px; border-bottom: 1px solid #f9f9f9; }
    </style>
</head>
<body>
    <div class="container">
        ${appTitle || sampleSize || allTimeRating || isBeforeAfter ? `
        <div style="background: #f8f9fa; border: 2px solid #3498db; border-radius: 8px; padding: 20px; margin-bottom: 30px; text-align: center;">
            <h3 style="margin: 0 0 15px 0; color: #2c3e50; border: none;">
              ${customTitle || (isBeforeAfter ? 'PLAYSTORE BEFORE-AFTER IMPACT ANALYSIS' : '📊 PLAY STORE REVIEWS AUDIT')}
            </h3>
            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; text-align: left;">
                ${appTitle ? `<div><strong>App:</strong> ${appTitle}</div>` : ''}
                ${
                  isBeforeAfter
                    ? `<div style="grid-column: 1 / -1;">
                         <strong>Sample:</strong> ${beforeCount ?? 0} reviews before + ${afterCount ?? 0} reviews after = ${sampleTotal ?? ((beforeCount ?? 0) + (afterCount ?? 0))} total
                       </div>`
                    : customTitle
                    ? (sampleSize ? `<div><strong>Places Analyzed:</strong> ${sampleSize} places</div>` : '')
                    : (sampleSize ? `<div><strong>Recent Sample:</strong> ${sampleSize} most recent reviews</div>` : '')
                }
                ${allTimeRating ? `<div><strong>All-Time Rating:</strong> ${allTimeRating}</div>` : ''}
                ${!isBeforeAfter && totalReviews ? `<div><strong>Total Reviews:</strong> ${totalReviews.toLocaleString()} reviews</div>` : ''}
                ${isBeforeAfter && displayEventDate ? `<div><strong>Event Date:</strong> ${displayEventDate}</div>` : ''}
                ${isBeforeAfter && windowSizeDays ? `<div><strong>Window:</strong> ${windowSizeDays} days before and after</div>` : ''}
                <div><strong>Generated:</strong> ${generatedDate}</div>
                <div style="grid-column: 1 / -1; text-align: center; margin-top: 10px; padding-top: 15px; border-top: 1px solid #dee2e6;"><strong>Powered by BlitzResearch Systems</strong></div>
            </div>
            ${isBeforeAfter ? `
              <div style="margin-top: 14px; padding: 12px; border-radius: 8px; background: #fff3cd; border: 1px solid #ffeeba; color: #856404; text-align: left;">
                <strong>⚠️ IMPORTANT:</strong> Ratings shown are calculated from the <strong>sampled reviews only</strong>, NOT the app's overall rating.
              </div>
            ` : ''}
        </div>
        ` : ''}
        ${processedHtmlContent}
        <div class="footer">
            <p><strong>Professional audit report generated using BlitzResearch</strong> | Analyzing verified reviews</p>
        </div>
    </div>
    ${chartDataScript ? `
    <script>
      ${chartDataScript}
      window.addEventListener('DOMContentLoaded', function() {
        // Process the HTML to insert chart and remove text version
        if (typeof processRatingDistributionSection === 'function') {
          processRatingDistributionSection();
        }
        
        const ctx = document.getElementById('ratingChart');
        if (ctx && typeof Chart !== 'undefined' && typeof chartData !== 'undefined') {
          new Chart(ctx, {
            type: 'bar',
            data: {
              labels: ['1★', '2★', '3★', '4★', '5★'],
              datasets: [
                {
                  label: 'All-Time Performance (' + chartData.global.total.toLocaleString() + ' reviews)',
                  data: chartData.global.percentages,
                  backgroundColor: [
                    'rgba(231, 76, 60, 0.8)',   // Red for 1★
                    'rgba(231, 76, 60, 0.6)',   // Red for 2★
                    'rgba(241, 196, 15, 0.8)',  // Yellow for 3★
                    'rgba(46, 204, 113, 0.6)',  // Green for 4★
                    'rgba(46, 204, 113, 0.8)'   // Green for 5★
                  ],
                  borderColor: [
                    'rgba(231, 76, 60, 1)',
                    'rgba(231, 76, 60, 1)',
                    'rgba(241, 196, 15, 1)',
                    'rgba(46, 204, 113, 1)',
                    'rgba(46, 204, 113, 1)'
                  ],
                  borderWidth: 1
                },
                {
                  label: 'Recent Sample (' + chartData.sample.total.toLocaleString() + ' reviews)',
                  data: chartData.sample.percentages,
                  backgroundColor: [
                    'rgba(231, 76, 60, 0.4)',   // Lighter red for 1★
                    'rgba(231, 76, 60, 0.3)',   // Lighter red for 2★
                    'rgba(241, 196, 15, 0.4)',  // Lighter yellow for 3★
                    'rgba(46, 204, 113, 0.3)',  // Lighter green for 4★
                    'rgba(46, 204, 113, 0.4)'   // Lighter green for 5★
                  ],
                  borderColor: [
                    'rgba(231, 76, 60, 1)',
                    'rgba(231, 76, 60, 1)',
                    'rgba(241, 196, 15, 1)',
                    'rgba(46, 204, 113, 1)',
                    'rgba(46, 204, 113, 1)'
                  ],
                  borderWidth: 1
                }
              ]
            },
            options: {
              responsive: true,
              maintainAspectRatio: true,
              plugins: {
                legend: {
                  display: true,
                  position: 'top',
                },
                tooltip: {
                  callbacks: {
                    label: function(context) {
                      const datasetLabel = context.dataset.label || '';
                      const value = context.parsed.y;
                      const index = context.dataIndex;
                      const count = context.datasetIndex === 0 
                        ? chartData.global.counts[index] 
                        : chartData.sample.counts[index];
                      return datasetLabel + ': ' + value + '% (' + count.toLocaleString() + ' reviews)';
                    }
                  }
                }
              },
              scales: {
                y: {
                  beginAtZero: true,
                  max: 100,
                  ticks: {
                    callback: function(value) {
                      return value + '%';
                    }
                  },
                  title: {
                    display: true,
                    text: 'Percentage of Reviews'
                  }
                },
                x: {
                  title: {
                    display: true,
                    text: 'Rating'
                  }
                }
              }
            }
          });
        }
      });
    </script>
    ` : ''}
</body>
</html>`

  return fullHtml
}

