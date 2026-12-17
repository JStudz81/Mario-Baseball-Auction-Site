# MSB Auction Agent Context Files

This project uses modular documentation files for efficient context management. Load only what's needed:

## Core (Always Load - ~80 lines)
- **AGENTS_README.md** - This file (project overview, quick commands, file map)

## Technical Docs (Load when relevant):
- **TECHSTACK.md** - Dependency versions, frameworks, build tools
- **DEPLOYMENT.md** - Hosting platforms, CI/CD, production setup  
- **SECURITY.md** - JWT, passwords, CORS, XSS prevention patterns
- **ARCHITECTURE.md** - System design, API endpoints, data flow

## Code Standards (Load during code review tasks):
- **CONTRIBUTING.md** - File structure, testing guidelines, PR checklist

## How to Use
Include specific docs in your context when the user's request matches:
- "How do I deploy?" → DEPLOYMENT.md
- "What dependencies should I install?" → TECHSTACK.md  
- "How is authentication implemented?" → SECURITY.md + ARCHITECTURE.md
- "Write a test for this service" → CONTRIBUTING.md


# Agents Documentation Index

This document provides an overview of the MSB Auction project's modular documentation structure. For detailed information, reference the specific documents listed below:

## 📚 Documentation Files

Load these files based on context needed:

### Core Overview (This File)
- **AGENTS.md** - Project overview, quick start commands, file map

### Technical Stack (Load when discussing tech choices)
- **TECHSTACK.md** - Dependency versions, frameworks, build tools reference

### Development & Deployment (Load during setup tasks)
- **DEPLOYMENT.md** - Hosting platforms, CI/CD pipelines, production setup
- **SECURITY.md** - Authentication patterns, CORS, XSS prevention, rate limiting

### Code Standards (Load for code review/testing tasks)
- **CONTRIBUTING.md** - File structure, TypeScript strict mode, testing guidelines, PR checklist