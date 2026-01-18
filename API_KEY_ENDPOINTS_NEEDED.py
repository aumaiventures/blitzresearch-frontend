# ============================================================================
# API KEY MANAGEMENT ENDPOINTS - ADD THESE TO backend_code.py
# ============================================================================

# Add these imports at the top if not already present:
# from cryptography.fernet import Fernet
# import base64

# You'll need to generate an encryption key and store it as an environment variable:
# ENCRYPTION_KEY = os.environ.get('ENCRYPTION_KEY', Fernet.generate_key().decode())
# cipher_suite = Fernet(ENCRYPTION_KEY.encode() if isinstance(ENCRYPTION_KEY, str) else ENCRYPTION_KEY)

# Helper function to mask API key
def mask_api_key(api_key):
    """Mask API key for display: AIza...X9pK"""
    if not api_key or len(api_key) < 8:
        return None
    return f"{api_key[:4]}...{api_key[-4:]}"

# Helper function to encrypt API key (optional but recommended)
def encrypt_api_key(api_key):
    """Encrypt API key before storing"""
    # If you're using encryption:
    # return cipher_suite.encrypt(api_key.encode()).decode()
    # For now, store as-is (you should encrypt in production)
    return api_key

# Helper function to decrypt API key
def decrypt_api_key(encrypted_key):
    """Decrypt API key after retrieving"""
    # If you're using encryption:
    # return cipher_suite.decrypt(encrypted_key.encode()).decode()
    # For now, return as-is
    return encrypted_key

# ============================================================================
# GET /me/api-keys - Get API key status (masked)
# ============================================================================
@app.route('/me/api-keys', methods=['GET'])
def get_api_key_status():
    """Get status of all API keys (masked)"""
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
        
        # Build response with masked keys
        response = {}
        
        # Google Maps API key
        if user.get('google_maps_api_key'):
            encrypted_key = user['google_maps_api_key']
            decrypted_key = decrypt_api_key(encrypted_key)
            response['google_maps'] = {
                'has_key': True,
                'masked_key': mask_api_key(decrypted_key),
                'last_updated': user.get('google_maps_api_key_updated_at', user.get('updated_at'))
            }
        else:
            response['google_maps'] = {
                'has_key': False
            }
        
        # YouTube API key
        if user.get('youtube_api_key'):
            encrypted_key = user['youtube_api_key']
            decrypted_key = decrypt_api_key(encrypted_key)
            response['youtube'] = {
                'has_key': True,
                'masked_key': mask_api_key(decrypted_key),
                'last_updated': user.get('youtube_api_key_updated_at', user.get('updated_at'))
            }
        else:
            response['youtube'] = {
                'has_key': False
            }
        
        return jsonify(response), 200
        
    except Exception as e:
        logger.error(f"Error getting API key status: {str(e)}")
        return jsonify({'error': 'Failed to get API key status'}), 500

# ============================================================================
# POST /me/api-keys/google-maps - Save Google Maps API key
# ============================================================================
@app.route('/me/api-keys/google-maps', methods=['POST'])
def save_google_maps_api_key():
    """Save Google Maps API key for user"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        data = request.json
        api_key = data.get('api_key', '').strip()
        
        if not api_key:
            return jsonify({'error': 'API key required'}), 400
        
        if not api_key.startswith('AIza') or len(api_key) < 20:
            return jsonify({'error': 'Invalid Google Maps API key format'}), 400
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        user_id = user['id']
        
        # Encrypt and save
        encrypted_key = encrypt_api_key(api_key)
        
        # Update user record
        update_result = supabase.table('users').update({
            'google_maps_api_key': encrypted_key,
            'google_maps_api_key_updated_at': datetime.utcnow().isoformat()
        }).eq('id', user_id).execute()
        
        if not update_result.data:
            return jsonify({'error': 'Failed to save API key'}), 500
        
        return jsonify({
            'success': True,
            'message': 'Google Maps API key saved successfully',
            'masked_key': mask_api_key(api_key)
        }), 200
        
    except Exception as e:
        logger.error(f"Error saving Google Maps API key: {str(e)}")
        return jsonify({'error': 'Failed to save API key'}), 500

# ============================================================================
# GET /me/api-keys/google-maps - Get full Google Maps API key (for script loading)
# ============================================================================
@app.route('/me/api-keys/google-maps', methods=['GET'])
def get_google_maps_api_key():
    """Get full Google Maps API key (for script loading only)"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        
        if not user.get('google_maps_api_key'):
            return jsonify({'error': 'No Google Maps API key found'}), 404
        
        # Decrypt and return
        encrypted_key = user['google_maps_api_key']
        decrypted_key = decrypt_api_key(encrypted_key)
        
        return jsonify({
            'api_key': decrypted_key
        }), 200
        
    except Exception as e:
        logger.error(f"Error getting Google Maps API key: {str(e)}")
        return jsonify({'error': 'Failed to get API key'}), 500

# ============================================================================
# DELETE /me/api-keys/google-maps - Delete Google Maps API key
# ============================================================================
@app.route('/me/api-keys/google-maps', methods=['DELETE'])
def delete_google_maps_api_key():
    """Delete Google Maps API key"""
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
            'google_maps_api_key': None,
            'google_maps_api_key_updated_at': None
        }).eq('id', user_id).execute()
        
        if not update_result.data:
            return jsonify({'error': 'Failed to delete API key'}), 500
        
        return jsonify({
            'success': True,
            'message': 'Google Maps API key removed successfully'
        }), 200
        
    except Exception as e:
        logger.error(f"Error deleting Google Maps API key: {str(e)}")
        return jsonify({'error': 'Failed to delete API key'}), 500

# ============================================================================
# POST /me/api-keys/youtube - Save YouTube API key
# ============================================================================
@app.route('/me/api-keys/youtube', methods=['POST'])
def save_youtube_api_key():
    """Save YouTube API key for user"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        data = request.json
        api_key = data.get('api_key', '').strip()
        
        if not api_key:
            return jsonify({'error': 'API key required'}), 400
        
        if not api_key.startswith('AIza') or len(api_key) < 20:
            return jsonify({'error': 'Invalid YouTube API key format'}), 400
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        user_id = user['id']
        
        # Encrypt and save
        encrypted_key = encrypt_api_key(api_key)
        
        # Update user record
        update_result = supabase.table('users').update({
            'youtube_api_key': encrypted_key,
            'youtube_api_key_updated_at': datetime.utcnow().isoformat()
        }).eq('id', user_id).execute()
        
        if not update_result.data:
            return jsonify({'error': 'Failed to save API key'}), 500
        
        return jsonify({
            'success': True,
            'message': 'YouTube API key saved successfully',
            'masked_key': mask_api_key(api_key)
        }), 200
        
    except Exception as e:
        logger.error(f"Error saving YouTube API key: {str(e)}")
        return jsonify({'error': 'Failed to save API key'}), 500

# ============================================================================
# GET /me/api-keys/youtube - Get full YouTube API key
# ============================================================================
@app.route('/me/api-keys/youtube', methods=['GET'])
def get_youtube_api_key():
    """Get full YouTube API key"""
    try:
        token = request.headers.get('Authorization', '').replace('Bearer ', '')
        if not token:
            return jsonify({'error': 'Token required'}), 401
        
        # Auth check
        user_result = supabase.table('users').select('*').eq('access_token', token).execute()
        if not user_result.data:
            return jsonify({'error': 'Invalid token'}), 401
        
        user = user_result.data[0]
        
        if not user.get('youtube_api_key'):
            return jsonify({'error': 'No YouTube API key found'}), 404
        
        # Decrypt and return
        encrypted_key = user['youtube_api_key']
        decrypted_key = decrypt_api_key(encrypted_key)
        
        return jsonify({
            'api_key': decrypted_key
        }), 200
        
    except Exception as e:
        logger.error(f"Error getting YouTube API key: {str(e)}")
        return jsonify({'error': 'Failed to get API key'}), 500

# ============================================================================
# DELETE /me/api-keys/youtube - Delete YouTube API key
# ============================================================================
@app.route('/me/api-keys/youtube', methods=['DELETE'])
def delete_youtube_api_key():
    """Delete YouTube API key"""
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
            'youtube_api_key': None,
            'youtube_api_key_updated_at': None
        }).eq('id', user_id).execute()
        
        if not update_result.data:
            return jsonify({'error': 'Failed to delete API key'}), 500
        
        return jsonify({
            'success': True,
            'message': 'YouTube API key removed successfully'
        }), 200
        
    except Exception as e:
        logger.error(f"Error deleting YouTube API key: {str(e)}")
        return jsonify({'error': 'Failed to delete API key'}), 500

