# Technology Stack Reference

## Frontend Dependencies (auction-frontend/package.json)
```json
{
  "@angular/common": "^22.3.0",
  "@angular/compiler": "^22.3.0",
  "@angular/core": "^22.3.0",
  "@angular/forms": "^22.3.0",
  "@angular/platform-browser": "^22.3.0",
  "@angular/router": "^22.3.0",
  "rxjs": "~7.8.0",
  "tslib": "^2.3.0"
}
```

## Backend Dependencies (auction-backend/package.json)
```json
{
  "express": "^4.18.2",
  "sqlite3": "6.0.1",
  "cors": "2.8.6",
  "bcrypt": "^6.0.0",
  "express-session": "^1.19.0",
  "jsonwebtoken": "^9.0.3"
}
```

## Key Framework Versions
- **Angular CLI**: v22.3.1 (latest stable)
- **TypeScript**: ~6.0.2 with strict mode enabled
- **RxJS**: ~7.8.0 for reactive programming
- **SQLite3**: v6.0.1 (development), PostgreSQL planned for production
- **JWT**: ^9.0.3 with bcrypt ^6.0.0 for password hashing

## Development Tools
- **Build Tool**: Angular CLI v22.3.1 (`ng` command)
- **Testing Framework**: Vitest (modern alternative to Jest)
- **Styling**: Custom CSS in `app.css` (no frameworks like Bootstrap required)
- **Routing**: Angular Router with lazy-loading support
- **State Management**: NgRx-style pattern using localStorage for persistence

## Database Options
- **Development**: SQLite3 (file-based: `sqlite.db`)
- **Production**: PostgreSQL (recommended for multi-user scenarios)
- **Migration Path**: Environment variable `DB_TYPE` switches between sqlite and postgresql