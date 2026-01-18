# How to Verify Environment Variable Setup

## Step 1: Check Current Configuration

The API base URL is defined in `src/lib/api.ts`:
```typescript
const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://blitz-research-hosting.replit.app'
```

## Step 2: Verify Locally (Development)

### Option A: Add Temporary Console Log

Add this temporarily at the top of `src/lib/api.ts` (after the BASE_URL line):

```typescript
const BASE_URL = import.meta.env.VITE_API_BASE_URL || 'https://blitz-research-hosting.replit.app'

// Temporary: Remove after verification
console.log('🔍 API Base URL:', BASE_URL)
console.log('🔍 Env var VITE_API_BASE_URL:', import.meta.env.VITE_API_BASE_URL)
```

### Option B: Check Browser Console

1. Start dev server: `npm run dev`
2. Open browser DevTools (F12)
3. Go to Console tab
4. Look for the console.log output showing the BASE_URL
5. Check Network tab → filter by your API calls → verify the URL in request headers

### Option C: Create .env File

1. Create `.env` file in project root:
   ```
   VITE_API_BASE_URL=https://blitz-research-hosting.replit.app
   ```

2. Restart dev server (Vite requires restart for env changes):
   ```bash
   npm run dev
   ```

3. Check console - should show the URL from .env

## Step 3: Test an API Call

### Quick Test: Verify Token Endpoint

1. Open browser DevTools → Console
2. Run this in console (replace `YOUR_TOKEN` with a real token):
   ```javascript
   fetch('https://blitz-research-hosting.replit.app/verify-token?token=YOUR_TOKEN')
     .then(r => r.json())
     .then(console.log)
   ```

3. Or check Network tab when logging in - verify the request URL matches your BASE_URL

## Step 4: Verify in Production (Netlify)

### Check Build Logs

1. Go to Netlify Dashboard → Deploys
2. Click on latest deploy → Build log
3. Look for environment variables being loaded

### Check Runtime

1. Deploy to Netlify
2. Open your site in browser
3. Open DevTools → Console
4. Add temporary console.log (see Step 2A) to see what URL is being used
5. Check Network tab → verify API calls use correct URL

### Verify Netlify Environment Variable

1. Netlify Dashboard → Site Settings → Environment Variables
2. Verify `VITE_API_BASE_URL` is set to: `https://blitz-research-hosting.replit.app`
3. If missing, add it and redeploy

## Step 5: Network Tab Verification

1. Open DevTools → Network tab
2. Filter by "Fetch/XHR"
3. Perform an action that triggers an API call (e.g., login, extract data)
4. Click on the request → Headers tab
5. Verify the Request URL starts with: `https://blitz-research-hosting.replit.app`

## Step 6: Quick Verification Script

Add this to your browser console to check:

```javascript
// Check if BASE_URL is accessible (if exported)
// Or check network requests directly
console.log('Checking API calls...')
fetch('https://blitz-research-hosting.replit.app/verify-token?token=test')
  .then(r => {
    console.log('✅ Backend is reachable')
    console.log('Status:', r.status)
  })
  .catch(e => {
    console.error('❌ Backend unreachable:', e)
  })
```

## Common Issues

### Issue: Still using old URL
- **Fix**: Clear browser cache, restart dev server, rebuild

### Issue: Environment variable not loading
- **Fix**: 
  - Ensure `.env` file is in project root (not in `src/`)
  - Restart dev server after creating/modifying `.env`
  - For Vite, env vars must start with `VITE_`

### Issue: Netlify not using env var
- **Fix**:
  - Verify env var name is exactly `VITE_API_BASE_URL`
  - Redeploy after adding env var
  - Check build logs for errors

## Expected Behavior

✅ **Working correctly:**
- Console shows: `BASE_URL: https://blitz-research-hosting.replit.app`
- Network requests go to: `https://blitz-research-hosting.replit.app/...`
- API calls succeed (if backend is running)

❌ **Not working:**
- Console shows: `BASE_URL: undefined` or old URL
- Network requests go to old URL
- 404 errors on API endpoints

