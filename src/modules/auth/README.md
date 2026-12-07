# Auth Module - API Usage

## Endpoints

### Get Authenticated User

```http
GET /auth/get-authenticated-user
Authorization: Bearer <token>
```

**Response:**

```json
{
  "id": "user-id",
  "name": "John Doe",
  "email": "john@example.com"
}
```

### Signup

#### Vendor Signup

```http
POST /auth/signup
Content-Type: application/json
```

**Request Body (Vendor):**

```json
{
  "fullName": "John Doe",
  "email": "vendor@example.com",
  "password": "SecurePass123",
  "businessName": "Doe's Catering",
  "pinLocation": {
    "latitude": 40.7128,
    "longitude": -74.006
  },
  "phoneNumber": "+1234567890",
  "role": "VENDOR",
  "verificationId": ["ID123", "ID456"]
}
```

**Request Body (Admin/Owner):**

```json
{
  "fullName": "Jane Admin",
  "email": "admin@example.com",
  "password": "SecurePass123",
  "phoneNumber": "+1234567890",
  "role": "ADMIN"
}
```

**Response:**

```json
{
  "success": true,
  "statusCode": 201,
  "message": "Vendor account created successfully. Pending admin approval."
}
```

**Note:**

- Vendors require `businessName` and `pinLocation` fields
- Vendor accounts are created with `UNAPPROVED` status and require admin approval
- After signup, an OTP will be sent to the email for verification

### Login

```http
POST /auth/login
Content-Type: application/json
```

**Request Body:**

```json
{
  "email": "john@example.com",
  "password": "password123"
}
```

**Success Response (Email Verified):**

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Login successful",
  "data": {
    "token": "jwt-token",
    "user": { ... },
    "requiresOtpVerification": false,
    "emailVerified": true
  }
}
```

**Success Response (Email NOT Verified):**

```json
{
  "success": true,
  "statusCode": 200,
  "message": "Login successful. Please verify your email.",
  "data": {
    "token": "jwt-token",
    "user": { ... },
    "requiresOtpVerification": true,
    "emailVerified": false
  }
}
```

**Account Inactive Response (403):**

```json
{
  "success": false,
  "statusCode": 403,
  "message": "Your account has been deactivated. Please contact support."
}
```

**Login Flow:**

1. User attempts to login with valid credentials
2. Login is **always successful** (token is generated)
3. Response includes `requiresOtpVerification` flag:
   - If `true` → Frontend should redirect to OTP verification page
   - If `false` → User has full access
4. User verifies email via OTP
5. Next login will have `requiresOtpVerification: false`

**Important Notes:**
- Users can login even if email is not verified
- Frontend should check `requiresOtpVerification` flag and redirect accordingly
- Vendors can login even if their account status is `UNAPPROVED` (pending admin approval)
- Only `INACTIVE` accounts are blocked from login

### Forgot Password

```http
POST /auth/forgot-password
Content-Type: application/json
```

**Request Body:**

```json
{
  "email": "john@example.com"
}
```

### Verify Forgot Password OTP

```http
POST /auth/verify-forgot-password-otp
Content-Type: application/json
```

**Request Body:**

```json
{
  "email": "john@example.com",
  "otp": "123456"
}
```

### Verify Reset Password

```http
POST /auth/verify-reset-password
Content-Type: application/json
```

**Request Body:**

```json
{
  "email": "john@example.com",
  "otp": "123456",
  "newPassword": "newpassword123"
}
```

### Verify Signup OTP

```http
POST /auth/verify-signup-otp
Content-Type: application/json
```

**Request Body:**

```json
{
  "email": "john@example.com",
  "otp": "123456"
}
```

### Change Password

```http
POST /auth/change-password
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "currentPassword": "oldpassword",
  "newPassword": "newpassword123"
}
```

### Apple Auth Callback

```http
POST /auth/apple/callback
Content-Type: application/json
```

**Request Body:**

```json
{
  "idToken": "apple-id-token",
  "user": { ... }
}
```

### Refresh Token

```http
POST /auth/refresh-token
Content-Type: application/json
```

**Request Body:**

```json
{
  "refreshToken": "refresh-token"
}
```

**Response:**

```json
{
  "accessToken": "new-jwt-token",
  "refreshToken": "new-refresh-token"
}
```

### Logout

```http
POST /auth/logout
Authorization: Bearer <token>
Content-Type: application/json
```

**Request Body:**

```json
{
  "refreshToken": "refresh-token"
}
```

### Logout All Devices

```http
POST /auth/logout-all-devices
Authorization: Bearer <token>
```

### Get Active Sessions

```http
GET /auth/active-sessions
Authorization: Bearer <token>
```

**Response:**

```json
{
  "sessions": [
    {
      "deviceId": "device-id",
      "ipAddress": "192.168.1.1",
      "userAgent": "Mozilla/5.0...",
      "createdAt": "2024-01-01T00:00:00Z"
    }
  ]
}
```
