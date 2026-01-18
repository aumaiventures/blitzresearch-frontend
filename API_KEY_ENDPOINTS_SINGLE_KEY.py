# ============================================================================
# API KEY MANAGEMENT ENDPOINTS - SINGLE GOOGLE API KEY (for Maps + YouTube)
# ============================================================================
# Since Google Maps and YouTube use the same Google API key, we store it once
# and use it for both services.

# Helper function to mask API key
def mask_api_key(api_key):
    """Mask API key for display: AIza...X9pK"""
    if not api_key or len(api_key) < 8:
        return None
    return f"{api_key[:4]}...{api_key[-4:]}"

# Helper function to encrypt API key (optional but recommended)
def encrypt_api_key(api_key):
    """Encrypt API key before storing"""
    # If you're using encryption (recommended):
    # from cryptography.fernet import Fernet
    # ENCRYPTION_KEY = os.environ.get('ENCRYPTION_KEY', Fernet.generate_key().decode())
    # cipher_suite = Fernet(ENCRYPTION_KEY.encode() if isinstance(ENCRYPTION_KEY, str) else ENCRYPTION_KEY)
    # return cipher_suite.encrypt(api_key.encode()).decode()
    # For now, store as-is (you should encrypt in production)
    return api_key

# Helper function to decrypt API key
def decrypt_api_key(encrypted_key):
    """Decrypt API key after retrieving"""
    # If you're using encryption:
    # from cryptography.fernet import Fernet
    # ENCRYPTION_KEY = os.environ.get('ENCRYPTION_KEY', Fernet.generate_key().decode())
    # cipher_suite = Fernet(ENCRYPTION_KEY.encode() if isinstance(ENCRYPTION_KEY, str) else ENCRYPTION_KEY)
    # return cipher_suite.decrypt(encrypted_key.encode()).decode()
    # For now, return as-is
    return encrypted_key

# ============================================================================
# GET /me/api-keys - Get API key status (masked)
# ============================================================================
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

# ============================================================================
# POST /me/api-keys/google-maps - Save Google API key (used for Maps + YouTube)
# ============================================================================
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

# ============================================================================
# GET /me/api-keys/google-maps - Get full Google API key
# ============================================================================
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

# ============================================================================
# DELETE /me/api-keys/google-maps - Delete Google API key
# ============================================================================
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

# ============================================================================
# POST /me/api-keys/youtube - Save Google API key (same as Maps)
# ============================================================================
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

# ============================================================================
# GET /me/api-keys/youtube - Get full Google API key (same as Maps)
# ============================================================================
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

# ============================================================================
# DELETE /me/api-keys/youtube - Delete Google API key (same as Maps)
# ============================================================================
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

