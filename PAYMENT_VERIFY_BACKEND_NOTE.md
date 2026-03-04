# Payment verification modal — backend fix

**Issue:** After a successful Razorpay payment, the user gets the receipt email but the landing page shows *"Payment verification failed. Contact support."*

**Cause:** The frontend calls `POST /verify-payment` after Razorpay succeeds and only treats it as success when the response matches a specific shape. If the backend returns something different (or a non-2xx status), the modal appears even though the payment and email already succeeded.

**Required backend change:** When payment verification succeeds, the **verify-payment** endpoint must return:

- **HTTP status:** `200`
- **JSON body:**  
  `{ "success": true, "access_token": "<JWT or login token>" }`

The frontend checks for exactly `result.success === true` and `result.access_token`. If either is missing or the status is not 2xx, it shows the failure alert.

**Optional:** Include `"message": "..."` in the body for error responses; the frontend will show that instead of the generic message.

No frontend change is required once the backend returns this shape on success.
