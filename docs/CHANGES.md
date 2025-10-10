# CHANGELOG

All notable changes to the Krum AI application will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2025-09-19

### 🎉 Major Release - Foundation Complete

This release represents the complete implementation of authentication, database integration, and project management system for the Krum AI application.

### Added
- **Authentication System**
  - NextAuth v5 integration with JWT sessions
  - Google OAuth authentication
  - GitHub OAuth authentication  
  - Email/Password authentication with bcrypt hashing
  - Custom PrismaAdapter for OAuth field transformation
  - Route protection middleware for `/chat/*` routes
  - Login and registration pages with comprehensive error handling

- **Database Layer**
  - PostgreSQL database with Neon hosting
  - Prisma ORM integration with snake_case naming convention
  - Dbmate migration management system
  - User authentication tables (users, accounts, sessions, verification_tokens)
  - Project management tables (projects, project_threads)
  - Comprehensive database indexes for performance

- **Project Management System**
  - Project-centric UI with sidebar navigation
  - Project creation, listing, and deletion
  - Thread organization within projects
  - Latest thread tracking per project
  - Auto project creation from homepage chat
  - URL-based routing `/chat?projectId={id}&threadId={threadId}`

- **UI/UX Enhancements**
  - Project-aware sidebar with collapsible thread lists
  - Breadcrumb navigation showing project/thread context
  - Enhanced empty states and onboarding flows
  - Responsive design with mobile optimization
  - Loading states and error handling improvements
  - Stream error handling with in-chat error display

- **LangGraph Integration**
  - Non-breaking integration with existing LangGraph flows
  - Thread metadata storage for UI navigation
  - Seamless project-to-chat navigation
  - Auto-message sending from homepage

### Changed
- Converted from mock data to real database-backed project/thread management
- Updated sidebar to show projects first, then threads within projects
- Enhanced chat interface with project context awareness
- Improved error handling to show in-chat errors instead of full-page overlays

### Technical Details
- **Architecture**: Next.js 14 + TypeScript + PostgreSQL + Prisma + NextAuth
- **Database Migrations**: 3 migrations applied for schema evolution
- **Authentication**: Custom PrismaAdapter resolving OAuth field transformation
- **State Management**: Zustand stores with database integration
- **Performance**: Optimized queries with proper indexing

### Migration Notes
- All existing LangGraph functionality preserved
- Database schema uses snake_case with Prisma camelCase mapping
- Environment variables added for authentication and database

---

## [Unreleased]

### Planned
- Advanced project management features
- Team collaboration capabilities
- Enhanced security with Row Level Security
- API development for third-party integrations

---

## Template for Future Releases

## [X.Y.Z] - YYYY-MM-DD

### Added
- New features

### Changed
- Changes in existing functionality

### Deprecated
- Soon-to-be removed features

### Removed
- Now removed features

### Fixed
- Bug fixes

### Security
- Vulnerability fixes
