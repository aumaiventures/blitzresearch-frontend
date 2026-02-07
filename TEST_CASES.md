# Tier-Aware UI Test Cases

This document outlines test cases for the tier-aware UI implementation across BlitzResearch.

## A. User Plan & Entitlements Fetching

### TC-A1: Plan Fetching on Login
**Steps:**
1. Log in with a valid token
2. Check browser console for API calls

**Expected:**
- `GET /me` endpoint is called
- User plan data is stored in `AuthContext`
- TopBar displays "Plan: Free/Starter/Pro" and "Credits: X"
- No console errors

### TC-A2: Plan Fetching Failure Handling
**Steps:**
1. Mock `/me` endpoint to return 500 error
2. Log in with valid token

**Expected:**
- App still loads (doesn't crash)
- TopBar shows credits but no plan badge (or shows default)
- No blank page or error screen

### TC-A3: Plan Refresh After Actions
**Steps:**
1. Log in
2. Generate a report (consumes credits)
3. Check if plan refreshes

**Expected:**
- Credits update in TopBar after report generation
- Plan status remains consistent

---

## B. Before-After Analysis Pro+ Lock

### TC-B1: Free User Access Attempt
**Steps:**
1. Log in as FREE tier user
2. Navigate to Play Store → Before–After Analysis

**Expected:**
- Locked state displayed (not date picker/extract button)
- Shows "Before–After Analysis" title
- Shows `LockedFeature` component with:
  - Lock icon
  - "This feature is available on Pro plan"
  - "You're currently on Free"
  - "Upgrade to Pro" button
- No date picker visible
- No extract button visible

### TC-B2: Starter User Access Attempt
**Steps:**
1. Log in as STARTER tier user
2. Navigate to Play Store → Before–After Analysis

**Expected:**
- Same locked state as FREE user
- Shows "You're currently on Starter"

### TC-B3: Pro User Access
**Steps:**
1. Log in as PRO tier user
2. Navigate to Play Store → Before–After Analysis

**Expected:**
- Full Before–After page loads normally
- Date picker visible
- Extract button visible
- All functionality works

### TC-B4: Direct Route Access (Non-Pro)
**Steps:**
1. Log in as FREE/STARTER user
2. Directly navigate to `/playstore/before-after` URL

**Expected:**
- Locked state shown (not blank page)
- No errors in console
- Upgrade CTA visible

### TC-B5: Backend FEATURE_LOCKED Error Handling
**Steps:**
1. Log in as FREE user
2. Manually trigger Before–After extraction (if somehow bypassed)
3. Backend returns `FEATURE_LOCKED_BEFORE_AFTER` error

**Expected:**
- Error message displayed: "Before–After Analysis is available on Pro plan. Upgrade to continue."
- No page crash
- No blank screen
- User can still navigate away

---

## C. Usage Limits & Extraction Buttons

### TC-C1: Free Plan Extraction Limit Display
**Steps:**
1. Log in as FREE user (with limits: 5 raw extractions)
2. Navigate to any tool (Bug Hunter, Trend Spotter, etc.)
3. Check extraction button area

**Expected:**
- `UsageIndicator` shows "Extractions used: X / 5"
- Shows remaining count if under limit
- Extract button enabled if under limit

### TC-C2: Free Plan Limit Reached
**Steps:**
1. Log in as FREE user
2. Use all 5 extractions
3. Navigate to any tool
4. Try to extract

**Expected:**
- `UsageIndicator` shows "Extractions used: 5 / 5"
- Shows red message: "You've reached your limit. Upgrade to continue."
- Extract button is **disabled**
- Button shows disabled state (grayed out)

### TC-C3: Starter Plan Extraction Limit
**Steps:**
1. Log in as STARTER user (with limits: e.g., 20 raw extractions)
2. Navigate to any tool

**Expected:**
- Shows usage: "Extractions used: X / 20"
- Extract button enabled if under limit

### TC-C4: Pro Plan No Limits Display
**Steps:**
1. Log in as PRO user
2. Navigate to any tool

**Expected:**
- No `UsageIndicator` shown (Pro has no limits)
- Extract button always enabled (unless other conditions)

### TC-C5: Quick Reports Limit (Free)
**Steps:**
1. Log in as FREE user (limit: 1 quick report)
2. Generate a Quick report
3. Try to generate another Quick report

**Expected:**
- Usage indicator shows "Quick reports used: 1 / 1"
- Generate Report button disabled or shows limit message
- Clear upgrade prompt

---

## D. Report Type Selector & Filtering

### TC-D1: Free User Report Types
**Steps:**
1. Log in as FREE user
2. Navigate to tool with report type selector (if any)

**Expected:**
- Only "Quick (10 credits)" option enabled
- "Standard (15 credits)" and "Deep (20 credits)" show lock icon
- Disabled options show tooltip: "Available on Starter+" or "Available on Pro"

### TC-D2: Starter User Report Types
**Steps:**
1. Log in as STARTER user
2. Navigate to tool with report type selector

**Expected:**
- "Quick (10 credits)" enabled
- "Standard (15 credits)" enabled
- "Deep (20 credits)" shows lock icon and disabled

### TC-D3: Pro User Report Types
**Steps:**
1. Log in as PRO user
2. Navigate to tool with report type selector

**Expected:**
- All three options enabled: Quick, Standard, Deep
- No lock icons

### TC-D4: Report Type Selection Persistence
**Steps:**
1. Select a report type
2. Navigate away and back

**Expected:**
- Selected report type persists (if applicable)
- Or resets to default allowed type

---

## E. Plan & Billing Page

### TC-E1: Plan & Billing Page Access
**Steps:**
1. Log in
2. Navigate to Settings → Plan & Billing

**Expected:**
- Page loads showing:
  - Current Plan badge
  - Credits Balance
  - Available Report Types (with checkmarks/X marks)
  - Usage Limits (if Free/Starter)
  - Upgrade CTA (if not Pro)

### TC-E2: Free Plan Display
**Steps:**
1. Log in as FREE user
2. Open Plan & Billing page

**Expected:**
- Shows "Current Plan: Free"
- Credits balance displayed
- Report Types:
  - ✅ Quick (10 credits)
  - ❌ Standard (15 credits) - "Starter+"
  - ❌ Deep (20 credits) - "Pro+"
- Usage Limits section shows:
  - Raw Extractions progress bar
  - Quick Reports progress bar
- Upgrade CTA visible

### TC-E3: Starter Plan Display
**Steps:**
1. Log in as STARTER user
2. Open Plan & Billing page

**Expected:**
- Shows "Current Plan: Starter"
- Report Types:
  - ✅ Quick
  - ✅ Standard
  - ❌ Deep - "Pro+"
- Usage Limits section visible
- Upgrade to Pro CTA visible

### TC-E4: Pro Plan Display
**Steps:**
1. Log in as PRO user
2. Open Plan & Billing page

**Expected:**
- Shows "Current Plan: Pro"
- All report types ✅ enabled
- No Usage Limits section (Pro has no limits)
- No upgrade CTA (or shows "You're on the highest plan")

### TC-E5: Expiry Date Display
**Steps:**
1. Log in as STARTER user with expiry date
2. Open Plan & Billing page

**Expected:**
- Shows "Expires: [formatted date]"
- Date is human-readable (e.g., "January 26, 2026")

---

## F. Homepage Pro Badges

### TC-F1: Before-After Badge (Non-Pro)
**Steps:**
1. Log in as FREE/STARTER user
2. Navigate to Homepage
3. Check decision list

**Expected:**
- "Where should we expand next?" decision visible
- In secondary section, "Before–After Analysis" shows Pro badge
- Badge is visible and styled correctly

### TC-F2: Before-After Badge (Pro)
**Steps:**
1. Log in as PRO user
2. Navigate to Homepage

**Expected:**
- Pro badge may still show (for consistency) OR hidden
- Before–After is clickable and works

### TC-F3: Navigation to Locked Feature
**Steps:**
1. Log in as FREE user
2. Click "Before–After Analysis" from homepage

**Expected:**
- Routes to Before–After page
- Shows locked state (not blank page)
- User can navigate back

---

## G. Backend Error Handling

### TC-G1: FEATURE_LOCKED_BEFORE_AFTER Error
**Steps:**
1. Log in as FREE user
2. Somehow trigger Before–After extraction (edge case)
3. Backend returns `{ error_code: "FEATURE_LOCKED_BEFORE_AFTER" }`

**Expected:**
- Error message: "Before–After Analysis is available on Pro plan. Upgrade to continue."
- No page crash
- No blank screen
- Error displayed in error banner
- User can dismiss and continue

### TC-G2: REPORT_TYPE_NOT_ALLOWED Error
**Steps:**
1. Log in as FREE user
2. Try to generate Standard or Deep report (if selector allows)
3. Backend returns `{ error_code: "REPORT_TYPE_NOT_ALLOWED" }`

**Expected:**
- Error message: "This report type is not available on your current plan. Upgrade to continue."
- Report type selector disables that option
- No crash

### TC-G3: Generic Backend Errors
**Steps:**
1. Trigger any extraction/report generation
2. Backend returns generic error

**Expected:**
- Error message displayed
- No blank page
- User can retry or navigate away

---

## H. Extraction Button States

### TC-H1: Button Disabled - Missing Inputs
**Steps:**
1. Navigate to any tool
2. Leave required fields empty
3. Check Extract button

**Expected:**
- Button disabled
- Shows disabled state (grayed out)

### TC-H2: Button Disabled - Limit Reached
**Steps:**
1. Log in as FREE user (5/5 extractions used)
2. Navigate to any tool
3. Fill all required fields
4. Check Extract button

**Expected:**
- Button disabled
- UsageIndicator shows limit reached message
- Button tooltip or message explains why disabled

### TC-H3: Button Enabled - Under Limit
**Steps:**
1. Log in as FREE user (3/5 extractions used)
2. Navigate to any tool
3. Fill all required fields

**Expected:**
- Button enabled
- UsageIndicator shows "3 / 5 (2 remaining)"
- Can click and extract

### TC-H4: Button Enabled - Pro User
**Steps:**
1. Log in as PRO user
2. Navigate to any tool
3. Fill all required fields

**Expected:**
- Button always enabled (no limit checks)
- No UsageIndicator shown

---

## I. Credit Display & Estimation

### TC-I1: Credit Estimation Before Generation
**Steps:**
1. Extract data (any tool)
2. Before generating report, check credit display

**Expected:**
- Shows "This report will use X credits"
- For LARGE datasets, shows amber warning: "⚠️ Large dataset detected. This will cost 10 extra credits."
- Credit breakdown visible

### TC-I2: Credit Display After Generation
**Steps:**
1. Generate a report
2. Check credit breakdown

**Expected:**
- Shows breakdown: "20 base + 10 (large dataset) = 30 credits"
- Credits remaining updated in TopBar
- Breakdown matches actual credits used

### TC-I3: Insufficient Credits
**Steps:**
1. Log in with 5 credits
2. Try to generate DEEP report (20 credits)

**Expected:**
- Generate Report button disabled
- Shows: "Not enough credits (need 20, you have 5)"
- "Add credits" link visible (placeholder for now)

---

## J. Sidebar Navigation

### TC-J1: Plan & Billing Menu Item
**Steps:**
1. Log in
2. Check Sidebar

**Expected:**
- Settings section visible
- "Plan & Billing" listed under Settings
- "API Keys" also listed
- Both clickable

### TC-J2: Before-After Badge in Sidebar
**Steps:**
1. Log in as FREE user
2. Check Play Store section in Sidebar

**Expected:**
- "Before–After Analysis" shows "Pro+" badge
- Badge is visible and styled

### TC-J3: Navigation to Plan & Billing
**Steps:**
1. Click Settings → Plan & Billing

**Expected:**
- Routes to Plan & Billing page
- Page loads correctly
- Shows current plan info

---

## K. Upgrade Flows

### TC-K1: Upgrade CTA from Locked Feature
**Steps:**
1. Log in as FREE user
2. Navigate to Before–After (locked)
3. Click "Upgrade to Pro" button

**Expected:**
- Opens pricing page in new tab
- URL: `https://blitzresearch.netlify.app/landingpage.html#pricing`
- Current tab remains open

### TC-K2: Upgrade CTA from Plan & Billing
**Steps:**
1. Log in as FREE/STARTER user
2. Navigate to Plan & Billing
3. Click "View Pricing" button

**Expected:**
- Opens pricing page in new tab
- Button shows arrow icon

### TC-K3: Upgrade CTA from Usage Limit
**Steps:**
1. Log in as FREE user (limit reached)
2. Try to extract
3. See limit message with upgrade prompt

**Expected:**
- Message includes upgrade link or CTA
- Clicking opens pricing page

---

## L. Cross-Tool Consistency

### TC-L1: Usage Indicator Consistency
**Steps:**
1. Log in as FREE user
2. Check all tools:
   - Bug Hunter
   - Health Check
   - Trend Spotter
   - Pain Point Miner
   - Content DNA Mapper
   - Market Mapper

**Expected:**
- All show UsageIndicator below Extract button
- Same styling and format
- Same limit key ("raw_extractions")

### TC-L2: Extract Button Disabling Consistency
**Steps:**
1. Log in as FREE user (limit reached)
2. Check all tools

**Expected:**
- All Extract buttons disabled
- Consistent disabled styling
- Consistent error messages

### TC-L3: Credit Display Consistency
**Steps:**
1. Generate reports in different tools
2. Check credit display format

**Expected:**
- Consistent format: "X credits" or "X base + Y (large dataset) = Z credits"
- Same styling across tools
- Credits update consistently in TopBar

---

## M. Edge Cases & Error Scenarios

### TC-M1: Plan Data Missing
**Steps:**
1. Mock `/me` to return no plan data
2. Log in

**Expected:**
- App still works
- Defaults to FREE tier behavior
- No crashes

### TC-M2: Invalid Tier Value
**Steps:**
1. Mock `/me` to return invalid tier (e.g., "PREMIUM")
2. Log in

**Expected:**
- Handles gracefully
- Defaults to FREE or shows error
- No crashes

### TC-M3: Negative Credits
**Steps:**
1. Mock credits to be negative
2. Check UI

**Expected:**
- Displays as "0 credits" or handles gracefully
- Generate buttons disabled
- No crashes

### TC-M4: Missing Entitlements Object
**Steps:**
1. Mock `/me` to return plan without entitlements
2. Log in

**Expected:**
- Defaults to FREE tier entitlements
- No crashes
- Features locked appropriately

### TC-M5: Network Error During Plan Fetch
**Steps:**
1. Disconnect network
2. Log in

**Expected:**
- App still loads
- Shows default/fallback state
- No blank page
- Can retry when network restored

---

## N. Integration Tests

### TC-N1: Full Flow - Free User Journey
**Steps:**
1. Log in as FREE user
2. Extract data (1/5)
3. Check usage indicator updates
4. Generate Quick report (1/1)
5. Try to extract again (2/5)
6. Try to generate another Quick report
7. Check limit reached states

**Expected:**
- Usage indicators update correctly
- Limits enforced correctly
- Error messages clear
- Upgrade prompts appear at right times

### TC-N2: Full Flow - Upgrade Path
**Steps:**
1. Log in as FREE user
2. Hit extraction limit
3. Click upgrade CTA
4. (Simulate upgrade to PRO)
5. Refresh page
6. Check all features unlocked

**Expected:**
- Upgrade CTA works
- After upgrade, limits removed
- Before–After unlocked
- All report types available

### TC-N3: Full Flow - Pro User Journey
**Steps:**
1. Log in as PRO user
2. Extract data multiple times
3. Generate different report types
4. Check Before–After works

**Expected:**
- No limits shown
- All features work
- No upgrade prompts
- Smooth experience

---

## O. Visual/UI Tests

### TC-O1: Lock Badge Styling
**Steps:**
1. Check all Pro badges and lock badges

**Expected:**
- Consistent purple/blue styling
- Proper sizing
- Visible but not intrusive
- Accessible contrast

### TC-O2: Usage Indicator Styling
**Steps:**
1. Check usage indicators across tools

**Expected:**
- Consistent text size and color
- Progress bars (if implemented) styled correctly
- Limit reached message in red
- Proper spacing

### TC-O3: Locked Feature Component
**Steps:**
1. View locked Before–After page

**Expected:**
- Centered layout
- Clear lock icon
- Readable text
- Prominent upgrade button
- Professional appearance

### TC-O4: Plan & Billing Page Layout
**Steps:**
1. View Plan & Billing page

**Expected:**
- Clean, organized layout
- Clear sections
- Progress bars readable
- Upgrade CTA prominent
- Responsive on mobile

---

## P. Performance Tests

### TC-P1: Plan Fetch Performance
**Steps:**
1. Log in
2. Measure time to display plan in TopBar

**Expected:**
- Plan displays within 1-2 seconds
- No blocking of UI
- Smooth loading

### TC-P2: Multiple Tool Navigation
**Steps:**
1. Navigate between multiple tools rapidly
2. Check plan/credits updates

**Expected:**
- No lag
- Plan/credits update correctly
- No duplicate API calls

---

## Q. Accessibility Tests

### TC-Q1: Keyboard Navigation
**Steps:**
1. Use keyboard only to navigate
2. Tab through locked features
3. Tab through upgrade buttons

**Expected:**
- All interactive elements focusable
- Clear focus indicators
- Can activate buttons with Enter/Space

### TC-Q2: Screen Reader Compatibility
**Steps:**
1. Use screen reader
2. Navigate locked features
3. Check usage indicators

**Expected:**
- Lock states announced clearly
- Usage limits announced
- Upgrade CTAs announced
- Error messages announced

---

## R. Browser Compatibility

### TC-R1: Chrome/Edge
**Steps:**
1. Test all features in Chrome/Edge

**Expected:**
- All features work
- No console errors
- Styling correct

### TC-R2: Firefox
**Steps:**
1. Test all features in Firefox

**Expected:**
- All features work
- No console errors
- Styling correct

### TC-R3: Safari
**Steps:**
1. Test all features in Safari

**Expected:**
- All features work
- No console errors
- Styling correct

---

## S. Mobile Responsiveness

### TC-S1: Mobile Layout
**Steps:**
1. View app on mobile device
2. Check all tier-aware UI elements

**Expected:**
- TopBar plan/credits visible
- Usage indicators readable
- Locked features display correctly
- Plan & Billing page responsive
- Buttons properly sized

---

## T. Data Persistence

### TC-T1: Plan Refresh After Credit Consumption
**Steps:**
1. Generate a report
2. Check if plan refreshes automatically

**Expected:**
- Credits update in TopBar
- Usage limits update (if applicable)
- No manual refresh needed

### TC-T2: Plan Persistence Across Sessions
**Steps:**
1. Log in
2. Check plan
3. Close browser
4. Reopen and log in again

**Expected:**
- Plan fetched fresh from backend
- No stale data
- Correct tier displayed

---

## Priority Test Cases (Must Test First)

1. **TC-B1**: Before-After lock for Free users
2. **TC-C2**: Extraction limit reached state
3. **TC-E1**: Plan & Billing page loads
4. **TC-G1**: Backend error handling doesn't crash
5. **TC-H2**: Extract button disabled when limit reached
6. **TC-N1**: Full Free user journey

---

## Test Data Requirements

### Test Users Needed:
- **FREE user**: 5 raw extractions limit, 1 quick report limit
- **STARTER user**: 20 raw extractions limit, unlimited quick/standard reports
- **PRO user**: No limits, all features unlocked

### Test Scenarios:
- User at limit (5/5 extractions)
- User near limit (4/5 extractions)
- User with 0 credits
- User with insufficient credits for report type
- User with expired plan (if applicable)

---

## Automated Test Suggestions

If implementing automated tests, focus on:
1. Plan fetching and state management
2. Lock state rendering (Before-After)
3. Usage indicator calculations
4. Button disabled states
5. Error handling (no crashes)
6. Navigation flows

