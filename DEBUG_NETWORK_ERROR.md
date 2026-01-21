# Debugging Network Error on Extraction

## Quick Checks

### 1. Check Browser Console
Open your browser's Developer Tools (F12) and check:
- **Console tab**: Look for `🔍 API Base URL:` - this shows what URL is being used
- **Network tab**: 
  - Filter by "Fetch/XHR"
  - Try extraction again
  - Click on the failed request
  - Check the **Request URL** - does it match your backend URL?
  - Check the **Status** - what error code is shown?

### 2. Verify Backend URL
The default backend URL is: `https://blitz-research-hosting.replit.app`

**Check if this is correct:**
1. Open browser console
2. Look for: `🔍 API Base URL: https://blitz-research-hosting.replit.app`
3. If it shows a different URL, you may need to set `VITE_API_BASE_URL` environment variable

### 3. Test Backend Connection
In your browser console, run:
```javascript
fetch('https://blitz-research-hosting.replit.app/verify-token?token=test')
  .then(r => {
    console.log('✅ Backend is reachable, Status:', r.status)
    return r.text()
  })
  .then(console.log)
  .catch(e => {
    console.error('❌ Backend unreachable:', e)
  })
```

## Common Issues & Solutions

### Issue 1: Backend URL is Wrong
**Symptoms**: Console shows different URL or 404 errors

**Solution**:
1. Create `.env` file in project root:
   ```
   VITE_API_BASE_URL=https://your-actual-backend-url.com
   ```
2. Restart dev server: `npm run dev`
3. Check console - should show new URL

### Issue 2: Backend is Down
**Symptoms**: "Failed to fetch" or "Could not resolve host"

**Solution**:
1. Verify backend is running
2. Check backend logs
3. Try accessing backend URL directly in browser
4. Contact backend team if needed

### Issue 3: CORS Error
**Symptoms**: Console shows CORS error, request shows "CORS policy" error

**Solution**:
- Backend needs to allow CORS from your frontend origin
- Backend should include headers:
  ```
  Access-Control-Allow-Origin: http://localhost:5173 (for dev)
  Access-Control-Allow-Methods: POST, GET, OPTIONS
  Access-Control-Allow-Headers: Content-Type
  ```

### Issue 4: Wrong Endpoint Path
**Symptoms**: 404 errors, but backend is reachable

**Solution**:
- Check Network tab → Request URL
- Verify endpoint path matches backend routes
- Example: `/playstore-extract` should exist on backend

### Issue 5: Network/Firewall Blocking
**Symptoms**: Request hangs or times out

**Solution**:
- Check firewall settings
- Try different network (mobile hotspot)
- Check if corporate VPN is blocking requests

## Detailed Error Messages

The improved error handling now shows:
- The exact backend URL being used
- Full error details in console
- More helpful error messages

Check the browser console for:
- `🔍 Backend URL being used:` - Shows the full request URL
- `🔍 Full error details:` - Shows error name, message, and stack trace

## Next Steps

1. **Open Browser DevTools** (F12)
2. **Go to Console tab**
3. **Try extraction again**
4. **Check the console logs** - they will show:
   - What backend URL is being used
   - Detailed error information
5. **Go to Network tab** - check the actual request:
   - Request URL
   - Status code
   - Response (if any)
   - Headers

## Still Having Issues?

Share these details:
1. Browser console output (especially the `🔍` logs)
2. Network tab screenshot of the failed request
3. Backend URL you're trying to connect to
4. Any CORS errors shown in console

