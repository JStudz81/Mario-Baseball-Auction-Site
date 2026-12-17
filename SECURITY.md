# Security Considerations

The following security measures are implemented and should be followed:

## 1. Password Hashing
- Use **bcrypt** with salt rounds (cost factor 10) for password storage
- Never store plain text passwords in database
- Hash verification on login attempts

## 2. JWT Token Management
- **Short-lived tokens**: JWT expires in 24 hours (`JWT_EXPIRES=24h`)
- Tokens stored in HTTP-only cookies via `express-session` (prevents XSS theft)
- Refresh token rotation for long sessions
- Blacklist invalidated tokens on logout

## 3. CORS Configuration
```javascript
// Only allow specific origins in production
app.use(cors({
  origin: 'https://your-production-domain.com',
  credentials: true
}));
```

## 4. XSS Prevention
- Angular's built-in content security and sanitization handles most XSS risks
- Escape all user inputs in templates (Angular does this automatically)
- Use `bypassSecurityTrustHtml` sparingly with strict validation

## 5. Input Validation
- Server-side validation on all POST/PUT requests
- Use Joi or express-validator for schema validation
- Never trust client input - always validate and sanitize

## 6. HTTPS Requirements
- **Mandatory** for production deployments
- Use Let's Encrypt (free SSL certificates) or managed hosting with auto-SSL
- HSTS headers should be set in reverse proxy configuration

## 7. Rate Limiting
Implement rate limiting to prevent brute force attacks:
```javascript
const rateLimit = require('express-rate-limit');
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100 // limit each IP to 100 requests per windowMs
});
app.use('/auth/login', limiter);
```

## Environment Variables for Security
```bash
# Authentication Configuration
JWT_SECRET=auction-secret-2027          # Change in production!
JWT_EXPIRES=24h                         # Token expiration time

# Database Configuration
DB_PATH=./sqlite.db                     # Path to SQLite database file
DB_TYPE=sqlite                          # Options: 'sqlite' or 'postgresql'
```