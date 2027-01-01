# MSB Auction Agent Context Files

This project uses modular documentation. Load only what the task needs.

## Core (always load)

- **README.md** — project overview, quick start, file map
- **AGENTS.md** — this index

## Technical docs (load when relevant)

- **ARCHITECTURE.md** — system design, API endpoints, database, auction rules
- **TECHSTACK.md** — dependency versions, frameworks, build tools
- **DEPLOYMENT.md** — local, LAN, and production hosting
- **SECURITY.md** — JWT, passwords, CORS, current security posture
- **auction-backend/README.md** — API server, tests, season import CLI
- **auction-frontend/README.md** — Angular serve/build/test commands

## Product and contribution

- **Planning.md** — product backlog
- **CONTRIBUTING.md** — file structure, testing, PR checklist

## How to use

- “How do I run this?” → README.md
- “How do I deploy?” → DEPLOYMENT.md
- “What dependencies should I install?” → TECHSTACK.md
- “How is authentication implemented?” → SECURITY.md + ARCHITECTURE.md
- “What does this API route do?” → ARCHITECTURE.md
- “Write a test” → CONTRIBUTING.md
- “What is left to build?” → Planning.md

## Documentation files

| File | Contents |
|------|----------|
| README.md | Overview, setup, screens, tests |
| ARCHITECTURE.md | Frontend/backend design, routes, schema, draft rules |
| TECHSTACK.md | Angular, Express, SQLite, Socket.IO versions |
| SECURITY.md | Implemented controls and known gaps |
| DEPLOYMENT.md | Ports, env files, production hosts |
| CONTRIBUTING.md | Structure, style, test commands |
| Planning.md | Feature checklist |
| auction-frontend/README.md | Angular CLI workflow |
| auction-backend/README.md | Backend run, tests, imports |
