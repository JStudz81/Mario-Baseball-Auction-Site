# Contributing Guidelines & Code Style Standards

## File Structure
The project follows a modular client-server architecture:

### Frontend Directory (`auction-frontend/`)
Main Angular frontend application built with Angular 22.x
- `src/app/` - Application modules and components
  - `auction/` - Main auction functionality module
  - `auth/` - Authentication guard and login/logout
  - `components/` - Reusable UI components (PlayerCard, BidForm, etc.)
  - `login/` - Login page components
  - `models/` - TypeScript data models/interfaces (Player, Bid, User, Team)
  - `routing/` - Route guards and lazy-loaded route definitions
  - `services/` - HTTP services, auth service, budget-manager service
  - `interceptors/` - HTTP request/response interceptors for auth tokens
- `src/index.html` - Application entry HTML file
- `src/main.ts` - Angular application bootstrap entry point
- `src/styles.css` (or `app.css`) - Global custom styles

### Backend Directory (`auction-backend/`)
Node.js Express backend REST API server
- `server.js` - Main application entry point with Express setup
- `database.js` - SQLite3 database initialization and operations
- `data.js` - Sample player data loading (fallback when no database)
- `fix-server.js` - Server utilities and helper functions

### Root Directory Files
- `readme.md` - Project overview, installation, quick start guide
- `ARCHITECTURE.md` - Detailed system design, API documentation, database schema
- `.gitignore` - Git ignore patterns (node_modules, .env, sqlite.db)
- `proxy.conf.json` - Angular dev server proxy configuration for backend calls

## Ignore Folders and Files

### Git Ignore Patterns
- `auction_env/` - Python virtual environment packages
- `auction-frontend/node_modules/` - npm dependencies
- `auction-backend/node_modules/` - Backend npm dependencies (if exists)
- `.env` - Environment variables files
- `sqlite.db` - SQLite database (can be regenerated)
- `dist/` - Angular production builds

### IDE/Editor Ignore Recommendations
- Large build directories to avoid indexing slowdowns
- OS-specific temp folders (.vscode, .idea project configs can be included)

## How to Run the App

### Development Mode Setup
```bash
# Install dependencies for both frontend and backend
cd msb-auction/auction-frontend && npm ci || npm install
cd ../auction-backend && npm ci || npm install

# Start development servers (Frontend runs on port 4200, Backend on 3000)
# Terminal 1: Frontend
cd msb-auction/auction-frontend
ng serve --host 0.0.0.0


## Development vs Production Configuration

**Development Mode:**
- SQLite database (file-based `./sqlite.db`)
- CORS enabled for `localhost:4200` origin
- Demo authentication mode (login accepts credentials for testing)
- Angular CLI hot reload enabled
- No security headers enforcement

**Production Mode:**
- PostgreSQL database recommended
- HTTPS/SSL required
- JWT secrets from secure environment variables
- Rate limiting middleware enabled
- Security headers (CSP, X-Frame-Options) configured

### Development vs Production Matrix

| Feature | Dev Mode | Production Mode |
|---------|----------|------------------|
| Database | SQLite (file/memory) | PostgreSQL |
| CORS | Enabled for localhost | Specific origin only |
| Auth Mode | Demo mode | JWT enforcement |
| Hot Reload | Enabled | Disabled |
| Security Headers | Not enforced | Configured via proxy |

# Terminal 2: Backend
cd msb-auction/auction-backend
npm start
```

### Production Build and Deployment
```bash
cd msb-auction/auction-frontend
ng build --configuration production --base-href /auction

# Built files in dist/auction/
```

## Code Style Standards

### 1. TypeScript Strict Mode
- Enable strict mode in `tsconfig.json` (`"strict": true`)
- No implicit any, enforce explicit types
- Use `any` only with comments explaining why

### 2. Component File Structure (Angular pattern)
```
my-component-name/
  ├── my-component-name.component.ts      // Logic and template imports
  ├── my-component-name.html              // Template only
  └── my-component-name.css               // Styles only
```

### 3. Service Pattern for Shared Logic
- Extract business logic to services (not components)
- Services should be testable in isolation
- Follow single responsibility principle

### 4. Naming Conventions
- Components: PascalCase with `.component.ts` suffix
- Services: PascalCase with `-service` suffix (e.g., `auth-service.service.ts`)
- Models/Interfaces: PascalCase (e.g., `Player.model.ts`)
- Directives/Pipes: PascalCase with `.directive.ts`/`.pipe.ts`


## Testing Guidelines

### 1. Test Pyramid Approach
- Unit tests: Services, models, utilities (highest priority)
- Integration tests: API endpoints, database interactions
- E2E tests: Critical user flows (lowest coverage target)

### 2. Coverage Targets
- Frontend services: 90%+
- Backend API routes: 85%+
- Overall target: 80%+ combined

### 3. Test Configuration (Vitest)
```json
{
  "scripts": {
    "test": "vitest",
    "test:coverage": "vitest --coverage",
    "test:e2e": "playwright test"
  }
}
```

### 4. Example Service Test
```typescript
import { AuthHttpService } from './auth-http.service';

describe('AuthHttpService', () => {
  it('should login user and return token', async () => {
    const service = new AuthHttpService(mockHttpClient);
    const result = await service.login(email, password);
    expect(result.success).toBe(true);
    expect(result.token).toBeTruthy();
  });
});
```

## Code Review Checklist

Before submitting PR or merging code:

- [ ] TypeScript strict mode compliance (no implicit any)
- [ ] Proper async/await error handling (try/catch or .pipe(catchError))
- [ ] Security vulnerabilities addressed (XSS, SQL injection prevention)
- [ ] Input validation on all API endpoints
- [ ] Unit tests written and passing
- [ ] Code follows existing patterns in codebase
- [ ] No console.log statements in production paths
- [ ] Documentation updated if new features added
- [ ] Responsive design tested (mobile/desktop)

## Best Practices Summary

1. **Separation of Concerns**: Keep components thin, logic in services
2. **Type Safety**: Use TypeScript interfaces for all data contracts
3. **Error Handling**: Centralized error handling with user-friendly messages
4. **Loading States**: Show spinners/skeleton loaders for async operations
5. **Optimistic UI**: Update UI immediately, rollback on server errors
6. **Memory Leaks**: Unsubscribe observables in `ngOnDestroy`

## References
- [readme.md](c:\Users\jacks\msb-auction\readme.md) - Project overview, installation instructions, quick start guide
