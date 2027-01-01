# MSB Auction - Architecture Document

## Overview

MSB Auction is a web-based sports player auction platform designed for fantasy sports leagues (particularly baseball). The application allows managers to draft players through bidding, tracks budgets, and manages team rosters throughout the auction process.

## Technology Stack

### Frontend
- **Framework**: Angular 22.x (Latest version)
- **Language**: TypeScript ~6.0.2
- **State Management**: NgRx-style pattern with localStorage persistence
- **Build Tool**: Angular CLI v22.3.1
- **Testing**: Vitest
- **Styling**: CSS (custom styles in app.css)
- **Routing**: Angular Router

### Backend
- **Runtime**: Node.js
- **Framework**: Express.js 4.18.2
- **Database**: SQLite3 (v6.0.1) - Currently; PostgreSQL planned for production
- **Authentication**: JWT with bcrypt password hashing
- **Session Management**: express-session
- **CORS**: Enabled for frontend-backend communication

### Key Dependencies

**Frontend:**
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

**Backend:**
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

## Project Structure

```
msb-auction/
├── auction-frontend/          # Angular frontend application
│   ├── src/
│   │   ├── app/
│   │   │   ├── auction/      # Main auction functionality
│   │   │   ├── auth/         # Authentication components
│   │   │   ├── components/   # Reusable UI components
│   │   │   ├── login/        # Login/logout pages
│   │   │   ├── models/       # Data models/interfaces
│   │   │   ├── routing/      # Route definitions
│   │   │   ├── services/     # HTTP, auth, data-manager services
│   │   │   └── interceptors/ # HTTP request/response interceptors
│   │   ├── index.html
│   │   ├── main.ts
│   │   ├── styles.css
│   │   └── global.d.ts
│   ├── angular.json
│   ├── package.json
│   └── tsconfig.json
│
├── auction-backend/           # Node.js Express backend
│   ├── server.js             # Main application entry point
│   ├── database.js           # SQLite3 database operations
│   ├── data.js               # Sample player data (fallback)
│   ├── package.json
│   └── fix-server.js         # Server utilities
│
├── .gitignore                # Git ignore patterns
├── package.json              # Root-level dependencies
├── app.js                    # Fallback/legacy server code
├── sqlite.db                 # SQLite database file
├── proxy.conf.json           # Proxy configuration for dev server
└── [documentation files]     # Architecture, plan, aspirations
```

## System Architecture

### Client-Server Architecture

The application follows a traditional client-server architecture:

**Frontend (Browser):** Angular SPA serving via localhost:4200 or production URL
**Backend (Node.js):** Express REST API on localhost:3000
**Database:** SQLite3 for development, PostgreSQL for production

### Data Flow

```

## API Endpoints

### Authentication
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/auth/register` | Register new user |
| POST | `/auth/login` | User login |
| GET | `/auth/me` | Get current user |
| POST | `/auth/logout` | User logout |

### Auction Data
| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/players` | List all players |
| GET | `/budget` | Get budget info |
| GET | `/leagues` | List leagues |
| GET | `/managers` | List managers/teams |
| GET | `/patches` | Get player patches |
| GET | `/api/schedule` | Regular-season schedule and scores |
| POST | `/api/schedule/games/:id/box-score` | Admin upload of a decoded game stat sheet; also posts the score |
| GET | `/api/schedule/games/:id/box-score` | Character batting and pitching box score for a game |
| GET | `/api/stats` | Season batting and pitching totals from uploaded box scores or an imported archive |
| GET | `/api/stats/:playerId` | One player's season totals and game log |
| GET | `/api/season-archive` | Whether a past season stats or standings archive has been imported |
| POST | `/api/season-archive` | Admin upload of a Fantasy/Noob stats workbook or the season standings workbook for a past season |

### Bid Operations (Planned)
| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/bids/place` | Place a bid |
| PUT | `/bids/:id` | Update bid |
| DELETE | `/bids/:playerId/owner` | Remove owner (release player) |

## Configuration

### Environment Variables
```bash
# Backend
JWT_SECRET=auction-secret-2027
JWT_EXPIRES=24h

# Frontend (angular.json)
baseHref: /
outputPath: dist/auction
servingPath: /auction

# Database
DB_PATH=./sqlite.db
DB_TYPE=sqlite  # or postgresql for production
```

### Development vs Production

**Development:**
- SQLite database in memory or file-based
- CORS enabled for localhost:4200
- No authentication enforcement (demo mode)
- Hot reload enabled

**Production (Recommended):**
- PostgreSQL database
- HTTPS required
- JWT secret from environment
- Rate limiting enabled
- Security headers configured

## Key Features

### Core Functionality
- Multi-league support
- Player grid/board view
- Manager/team selection
- Real-time budget tracking
- Bid placement and validation
- Auction history tracking
- Undo functionality
- Search/filter players
- Sort by name/bid
- Patch notes display

### User Features (Planned)
- User registration/login
- Password recovery
- Profile management
- Team name customization
- Export auction data
- Import saved auctions

### Admin Features (Future)
- Auction start/stop controls
- Freeze/unfreeze players
- Budget adjustments
- Audit logs
- Notifications

## Security Considerations

1. **Password Hashing**: Bcrypt with salt rounds (cost factor 10)
2. **JWT Tokens**: Short-lived (24 hours), stored in session
3. **CORS**: Configured for specific origin only
4. **XSS Prevention**: Angular's built-in sanitization
5. **Input Validation**: Server-side validation on all inputs
6. **HTTPS Required**: For production deployments

## Future Improvements

### Short-term (Next Sprint)
- Implement user authentication fully
- Switch to PostgreSQL database
- Add auction timer countdown
- Implement player freeze after auction
- Add team roster view
- Improve UI/UX design

### Medium-term (This Quarter)
- Real-time bid notifications
- Chat/messaging between managers
- Draft pick system for free agents
- Mobile-responsive improvements
- Social media sharing

### Long-term (Next Year)
- Multi-platform support (desktop app)
- Advanced analytics dashboard
- Integration with sports data APIs
- Tournament/competition modes
- Cloud hosting deployment

## Deployment Considerations

### Hosting Options
1. **Heroku**: Easy deployment, SQLite via Heroku Postgres
2. **AWS EC2**: Full control, requires SSL setup
3. **Vercel + Railway**: Static frontend + backend separation
4. **Docker Containers**: Containerized deployment

### CI/CD Setup Example
```yaml
# GitHub Actions example
on:
  push:
    branches: [main]

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - name: Build frontend
        run: cd auction-frontend && npm ci && ng build
      - name: Test backend
        run: cd auction-backend && npm ci && npm test
```

## Contributing Guidelines

### Code Style
- Use TypeScript strict mode
- Component files: `.component.ts` + separate `.html`, `.css`
- Service pattern for shared logic
- Consistent naming conventions

### Testing Strategy
- Unit tests for services and models
- E2E testing with Protractor or Cypress
- Coverage target: 80%+

## Known Issues & Limitations

1. **SQLite in Production**: Current setup uses SQLite; migrate to PostgreSQL for production
2. **Demo Auth Mode**: Login accepts any credentials - needs proper auth implementation
3. **No Real-time Updates**: Bidding not synchronized across users yet
4. **Mobile Responsiveness**: Needs improvement on mobile devices

## Version History

| Version | Date | Changes |
|---------|------|---------|
| 1.0.0 | Dec 2026 | Initial architecture document |
| 0.9.0 | Nov 2026 | Core auction functionality added |
| 0.8.0 | Oct 2026 | Angular migration to v22 |

---

*Last updated: December 2026*
*Maintained by MSB Auction Team*
