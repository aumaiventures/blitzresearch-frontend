# Backend Implementation Instructions: Google API Key Management

## Overview
The frontend needs backend endpoints to save, retrieve, and delete Google API keys. Since Google Maps and YouTube use the same Google API key, we store it once in a single field.

---

## Step 1: Database Schema Update

Add these columns to your Supabase `users` table:

```sql
ALTER TABLE users 
ADD COLUMN IF NOT EXISTS google_api_key TEXT,
ADD COLUMN IF NOT EXISTS google_api_key_updated_at TIMESTAMP;
```

**Note:** If the columns already exist, the `IF NOT EXISTS` clause will prevent errors.

---

## Step 2: Add Helper Functions

Add these helper functions to your `backend_code.py` file (add them near the top, after your imports and before your routes):

```python
# Helper function to mask API key for display
def mask_api_key(api_key):
    """Mask API key for display: AIza...X9pK"""
    if not api_key or len(api_key) < 8:
        return None
    return f"{api_key[:4]}...{api_key[-4:]}"

# Helper function to encrypt API key (optional but recommended)
def encrypt_api_key(api_key):
    """Encrypt API key before storing"""
    # For now, store as-is (you can add encryption later)
    # To add encryption, install: pip install cryptography
    # Then uncomment and use Fernet encryption
    return api_key

# Helper function to decrypt API key
def decrypt_api_key(encrypted_key):
    """Decrypt API key after retrieving"""
    # For now, return as-is (matches encrypt_api_key)
    return encrypted_key
```

---

## Step 3: Add API Key Endpoints

Add these routes to your `backend_code.py` file. **Add them after the `/verify-token` route** (around line 947):

### 3.1 GET /me/api-keys - Get API Key Status

```python
@app.route('/me/api-keys', methods=['GET'])
def get_api_key_status():
    """Get status of Google API key (used for both Maps and YouTube)"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        
        # Build response - same key for both services
        google_api_key = user.get('google_api_key')
        
        if google_api_key:
            encrypted_key = google_api_key
            decrypted_key = decrypt_api_key(encrypted_key)
            masked = mask_api_key(decrypted_key)
            last_updated = user.get('google_api_key_updated_at', user.get('updated_at'))
            
            # Return same key status for both services
            response = {
                'google_maps': {
                    'has_key': True,
                    'masked_key': masked,
                    'last_updated': last_updated
                },
                'youtube': {
                    'has_key': True,
                    'masked_key': masked,
                    'last_updated': last_updated
                }
            }
        else:
            response = {
                'google_maps': {
                    'has_key': False
                },
                'youtube': {
                    'has_key': False
                }
            }
        
        return jsonify(response), 200
        
    except Exception as e:
        logger.error(f"Error getting API key status: {str(e)}")
        return jsonify({'error': 'Failed to get API key status'}), 500
```

### 3.2 POST /me/api-keys/google-maps - Save Google API Key

```python
@app.route('/me/api-keys/google-maps', methods=['POST'])
def save_google_maps_api_key():
    """Save Google API key (used for both Maps and YouTube)"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        data = request.json
        api_key = data.get('api_key', '').strip()
        
        if not api_key:
            return jsonify({'error': 'API key required'}), 400
        
        if not api_key.startswith('AIza') or len(api_key) < 20:
            return jsonify({'error': 'Invalid Google API key format'}), 400
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        user_id = user['id']
        
        # Encrypt and save (same key for both services)
        encrypted_key = encrypt_api_key(api_key)
        
        # Update user record - store in single field
        update_result = supabase.table('users').update({
            'google_api_key': encrypted_key,
            'google_api_key_updated_at': datetime.utcnow().isoformat()
        }).eq('id', user_id).execute()
        
        if not update_result.data:
            return jsonify({'error': 'Failed to save API key'}), 500
        
        return jsonify({
            'success': True,
            'message': 'Google API key saved successfully (used for Maps and YouTube)',
            'masked_key': mask_api_key(api_key)
        }), 200
        
    except Exception as e:
        logger.error(f"Error saving Google API key: {str(e)}")
        return jsonify({'error': 'Failed to save API key'}), 500
```

### 3.3 GET /me/api-keys/google-maps - Get Full Google API Key

```python
@app.route('/me/api-keys/google-maps', methods=['GET'])
def get_google_maps_api_key():
    """Get full Google API key (used for both Maps and YouTube)"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        
        if not user.get('google_api_key'):
            return jsonify({'error': 'No Google API key found'}), 404
        
        # Decrypt and return
        encrypted_key = user['google_api_key']
        decrypted_key = decrypt_api_key(encrypted_key)
        
        return jsonify({
            'api_key': decrypted_key
        }), 200
        
    except Exception as e:
        logger.error(f"Error getting Google API key: {str(e)}")
        return jsonify({'error': 'Failed to get API key'}), 500
```

### 3.4 DELETE /me/api-keys/google-maps - Delete Google API Key

```python
@app.route('/me/api-keys/google-maps', methods=['DELETE'])
def delete_google_maps_api_key():
    """Delete Google API key (removes from both Maps and YouTube)"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        user_id = user['id']
        
        # Remove API key
        update_result = supabase.table('users').update({
            'google_api_key': None,
            'google_api_key_updated_at': None
        }).eq('id', user_id).execute()
        
        if not update_result.data:
            return jsonify({'error': 'Failed to delete API key'}), 500
        
        return jsonify({
            'success': True,
            'message': 'Google API key removed successfully'
        }), 200
        
    except Exception as e:
        logger.error(f"Error deleting Google API key: {str(e)}")
        return jsonify({'error': 'Failed to delete API key'}), 500
```

### 3.5 POST /me/api-keys/youtube - Save Google API Key (Same as Maps)

```python
@app.route('/me/api-keys/youtube', methods=['POST'])
def save_youtube_api_key():
    """Save Google API key (same key used for YouTube and Maps)"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        data = request.json
        api_key = data.get('api_key', '').strip()
        
        if not api_key:
            return jsonify({'error': 'API key required'}), 400
        
        if not api_key.startswith('AIza') or len(api_key) < 20:
            return jsonify({'error': 'Invalid Google API key format'}), 400
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        user_id = user['id']
        
        # Encrypt and save (same key for both services)
        encrypted_key = encrypt_api_key(api_key)
        
        # Update user record - store in single field
        update_result = supabase.table('users').update({
            'google_api_key': encrypted_key,
            'google_api_key_updated_at': datetime.utcnow().isoformat()
        }).eq('id', user_id).execute()
        
        if not update_result.data:
            return jsonify({'error': 'Failed to save API key'}), 500
        
        return jsonify({
            'success': True,
            'message': 'Google API key saved successfully (used for Maps and YouTube)',
            'masked_key': mask_api_key(api_key)
        }), 200
        
    except Exception as e:
        logger.error(f"Error saving Google API key: {str(e)}")
        return jsonify({'error': 'Failed to save API key'}), 500
```

### 3.6 GET /me/api-keys/youtube - Get Full Google API Key (Same as Maps)

```python
@app.route('/me/api-keys/youtube', methods=['GET'])
def get_youtube_api_key():
    """Get full Google API key (same key used for YouTube and Maps)"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        
        if not user.get('google_api_key'):
            return jsonify({'error': 'No Google API key found'}), 404
        
        # Decrypt and return
        encrypted_key = user['google_api_key']
        decrypted_key = decrypt_api_key(encrypted_key)
        
        return jsonify({
            'api_key': decrypted_key
        }), 200
        
    except Exception as e:
        logger.error(f"Error getting Google API key: {str(e)}")
        return jsonify({'error': 'Failed to get API key'}), 500
```

### 3.7 DELETE /me/api-keys/youtube - Delete Google API Key (Same as Maps)

```python
@app.route('/me/api-keys/youtube', methods=['DELETE'])
def delete_youtube_api_key():
    """Delete Google API key (removes from both Maps and YouTube)"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        user_id = user['id']
        
        # Remove API key (same field for both services)
        update_result = supabase.table('users').update({
            'google_api_key': None,
            'google_api_key_updated_at': None
        }).eq('id', user_id).execute()
        
        if not update_result.data:
            return jsonify({'error': 'Failed to delete API key'}), 500
        
        return jsonify({
            'success': True,
            'message': 'Google API key removed successfully'
        }), 200
        
    except Exception as e:
        logger.error(f"Error deleting Google API key: {str(e)}")
        return jsonify({'error': 'Failed to delete API key'}), 500
```

---

## Step 4: Update Existing Endpoints to Use Saved Keys

**Important:** Update your existing Google Maps and YouTube endpoints to check for saved keys first.

### For Google Maps endpoints:
Before making API calls, check if the user has a saved key:
```python
# In your Google Maps endpoints (e.g., /google-maps-market-mapper-data)
user_result = supabase.table('users').select('*').eq('access_token', token).execute()
user = user_result.data[0]

# Use saved key if available, otherwise use provided key
api_key = user.get('google_api_key')
if api_key:
    api_key = decrypt_api_key(api_key)
else:
    api_key = data.get('api_key')  # Fallback to provided key
```

### For YouTube endpoints:
Same logic - check for saved key first:
```python
# In your YouTube endpoints (e.g., /youtube-trend-spotter)
user_result = supabase.table('users').select('*').eq('access_token', token).execute()
user = user_result.data[0]

# Use saved key if available, otherwise use provided key
api_key = user.get('google_api_key')
if api_key:
    api_key = decrypt_api_key(api_key)
else:
    api_key = data.get('youtube_api_key') or data.get('api_key')  # Fallback to provided key
```

---

## Step 5: Testing

After implementing, test these endpoints:

### Test 1: Save API Key
```bash
curl -X POST https://your-backend-url/me/api-keys/google-maps \
  -H "Authorization: Bearer YOUR_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"api_key": "AIzaSyTest123456789012345678901234567890"}'
```

Expected response:
```json
{
  "success": true,
  "message": "Google API key saved successfully (used for Maps and YouTube)",
  "masked_key": "AIza...7890"
}
```

### Test 2: Get Status
```bash
curl -X GET https://your-backend-url/me/api-keys \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Expected response:
```json
{
  "google_maps": {
    "has_key": true,
    "masked_key": "AIza...7890",
    "last_updated": "2024-01-01T12:00:00"
  },
  "youtube": {
    "has_key": true,
    "masked_key": "AIza...7890",
    "last_updated": "2024-01-01T12:00:00"
  }
}
```

### Test 3: Get Full Key
```bash
curl -X GET https://your-backend-url/me/api-keys/google-maps \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Expected response:
```json
{
  "api_key": "AIzaSyTest123456789012345678901234567890"
}
```

### Test 4: Delete Key
```bash
curl -X DELETE https://your-backend-url/me/api-keys/google-maps \
  -H "Authorization: Bearer YOUR_TOKEN"
```

Expected response:
```json
{
  "success": true,
  "message": "Google API key removed successfully"
}
```

---

## Important Notes

1. **Single Key Storage**: Both Maps and YouTube use the same `google_api_key` field in the database.

2. **Encryption (Optional)**: The code includes placeholder functions for encryption. To enable:
   - Install: `pip install cryptography`
   - Generate key: `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`
   - Add to environment: `ENCRYPTION_KEY=your_generated_key`
   - Uncomment encryption code in helper functions

3. **Backward Compatibility**: Existing endpoints should still accept `api_key` in the request body as a fallback if no saved key exists.

4. **Error Handling**: All endpoints include proper error handling and logging.

5. **Security**: API keys are masked in status responses (only first 4 and last 4 characters shown).

---

## Summary

- ✅ Add 2 columns to `users` table: `google_api_key`, `google_api_key_updated_at`
- ✅ Add 3 helper functions: `mask_api_key`, `encrypt_api_key`, `decrypt_api_key`
- ✅ Add 7 endpoints: GET/POST/DELETE for `/me/api-keys` and `/me/api-keys/google-maps` and `/me/api-keys/youtube`
- ✅ Update existing Maps/YouTube endpoints to use saved keys when available
- ✅ Test all endpoints

Once implemented, the frontend will be able to save, retrieve, and use Google API keys seamlessly!

