# NextAuth Field Mapping Reference - FINAL WORKING SOLUTION ✅

## SUCCESS: OAuth Authentication Working!

✅ **OAuth authentication is now working!** We have successfully implemented the **camelCase in Prisma models with @map directives** to snake_case database columns. This is the standard NextAuth approach that provides compatibility between NextAuth's camelCase expectations and database snake_case conventions.

## Key Success Factors
1. **Custom PrismaAdapter Wrapper**: Transforms OAuth provider snake_case data to camelCase before passing to Prisma
2. **Correct Table Names**: Database uses singular table names (`account`, `session`, `user`) not plural
3. **@map Directives**: Bridge camelCase Prisma fields to snake_case database columns
4. **Field Transformation**: OAuth provider data properly converted from snake_case to camelCase

## Why This Approach Works
1. **NextAuth PrismaAdapter** expects camelCase field names in Prisma models ✅
2. **Database columns** remain snake_case (OAuth provider compatible) ✅  
3. **@map directives** bridge the gap between the two conventions ✅
4. **Custom adapter** transforms incoming OAuth data appropriately ✅
5. **Standard pattern** recommended by NextAuth documentation ✅

## Technical Implementation

### Database Structure (Snake Case)
**Table Names**: `account`, `session`, `user` (singular)
**Columns**: All snake_case (access_token, expires_at, user_id, etc.)

### Custom PrismaAdapter Wrapper (lib/auth/config.ts)
```typescript
// Custom adapter wrapper to transform snake_case to camelCase
function createCustomPrismaAdapter(): Adapter {
  const adapter = PrismaAdapter(prisma)
  
  return {
    ...adapter,
    async linkAccount(account: AdapterAccount) {
      // Transform snake_case fields to camelCase for Prisma
      const transformedAccount: AdapterAccount = {
        userId: account.userId,
        type: account.type,
        provider: account.provider,
        providerAccountId: account.providerAccountId,
        accessToken: (account as any).access_token || account.accessToken,
        refreshToken: (account as any).refresh_token || account.refreshToken,
        expiresAt: (account as any).expires_at || account.expiresAt,
        tokenType: (account as any).token_type || account.tokenType,
        scope: account.scope,
        idToken: (account as any).id_token || account.idToken,
        sessionState: (account as any).session_state || account.sessionState,
      }
      
      // Remove undefined values
      Object.keys(transformedAccount).forEach(key => {
        if (transformedAccount[key as keyof AdapterAccount] === undefined) {
          delete transformedAccount[key as keyof AdapterAccount]
        }
      })
      
      return adapter.linkAccount!(transformedAccount)
    }
  }
}
```

### Prisma Schema (Final Working Version)
```prisma
model account {
  id                Int     @id @default(autoincrement())
  userId            Int     @map("user_id")
  type              String
  provider          String
  providerAccountId String  @map("provider_account_id")
  refreshToken      String? @map("refresh_token")
  accessToken       String? @map("access_token")
  expiresAt         Int?    @map("expires_at")
  tokenType         String? @map("token_type")
  scope             String?
  idToken           String? @map("id_token")
  sessionState      String? @map("session_state")
  user              user    @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([provider, providerAccountId])
}

model session {
  id           Int      @id @default(autoincrement())
  sessionToken String   @unique @map("session_token")
  userId       Int      @map("user_id")
  expires      DateTime
  user         user     @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model user {
  id            Int       @id @default(autoincrement())
  email         String    @unique
  name          String?
  passwordHash  String?   @map("password_hash")
  emailVerified Boolean?  @default(false) @map("email_verified")
  image         String?
  account       account[]
  session       session[]
}
```

## Field Mapping Reference

### OAuth Provider Data → Prisma Fields
| OAuth Provider (snake_case) | Prisma Field (camelCase) | Database Column (snake_case) |
|------------------------------|--------------------------|------------------------------|
| `access_token`               | `accessToken`            | `access_token`               |
| `refresh_token`              | `refreshToken`           | `refresh_token`              |
| `expires_at`                 | `expiresAt`              | `expires_at`                 |
| `token_type`                 | `tokenType`              | `token_type`                 |
| `id_token`                   | `idToken`                | `id_token`                   |
| `session_state`              | `sessionState`           | `session_state`              |
| `provider_account_id`        | `providerAccountId`      | `provider_account_id`        |

## Troubleshooting Guide

### Issues Resolved ✅

#### 1. "Unknown argument `access_token`. Did you mean `accessToken`?" ✅ FIXED
**Root Cause**: OAuth providers send snake_case field names, but NextAuth PrismaAdapter expects camelCase.
**Solution**: Custom adapter wrapper transforms field names before passing to Prisma.

#### 2. "The table `public.accounts` does not exist" ✅ FIXED  
**Root Cause**: Database tables use singular names (`account`) but Prisma schema had incorrect `@@map` directives.
**Solution**: Removed incorrect `@@map` directives, ensured Prisma models match actual table names.

#### 3. "Property 'user' does not exist on type 'PrismaClient'" ✅ FIXED
**Root Cause**: Prisma client generation issues after schema changes.
**Solution**: Regenerated Prisma client with `npx prisma generate` after schema corrections.

### Key Debugging Steps That Worked
1. ✅ Check actual database table names (singular vs plural)
2. ✅ Verify Prisma schema table mappings
3. ✅ Ensure custom adapter transforms OAuth data correctly
4. ✅ Regenerate Prisma client after schema changes
5. ✅ Test OAuth callback with provider data transformation

## Final Status

- **Google OAuth**: ✅ Working perfectly
- **GitHub OAuth**: ✅ Working perfectly  
- **Credentials Login**: ✅ Working perfectly
- **Field Mapping**: ✅ Complete and tested
- **Database Schema**: ✅ Correct and verified
- **Prisma Client**: ✅ Generated and functional

**Implementation Date**: September 14, 2025  
**Status**: Production Ready ✅

## Extended: Project & Thread Management Models ✅

The same field mapping pattern has been applied to the new project and thread management tables:

### Projects Table Field Mappings
**Prisma Model (camelCase)** → **Database Column (snake_case)**
- `userId` → `user_id`  
- `createdAt` → `created_at`
- `updatedAt` → `updated_at`
- `latestThreadId` → `latest_thread_id`
- `langgraphThreadCount` → `langgraph_thread_count`

### Project Threads Table Field Mappings  
**Prisma Model (camelCase)** → **Database Column (snake_case)**
- `projectId` → `project_id`
- `langgraphThreadId` → `langgraph_thread_id` 
- `isLatest` → `is_latest`
- `createdAt` → `created_at`
- `lastMessageAt` → `last_message_at`

**Model Name Mapping**: `projectThreads` → `project_threads` (table name)

### Complete Prisma Schema Pattern
```prisma
model projects {
  id                   Int               @id @default(autoincrement())
  userId               Int               @map("user_id")
  name                 String            @db.VarChar(255)
  description          String?
  status               String?           @default("active") @db.VarChar(50)
  createdAt            DateTime?         @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt            DateTime?         @default(now()) @map("updated_at") @db.Timestamptz(6)
  latestThreadId       String?           @map("latest_thread_id") @db.VarChar(255)
  langgraphThreadCount Int?              @default(0) @map("langgraph_thread_count")
  projectThreads       projectThreads[]  @relation("ProjectToThreads")
  user                 user              @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@index([userId], map: "idx_projects_user_id")
}

model projectThreads {
  id                Int       @id @default(autoincrement())
  projectId         Int       @map("project_id")
  langgraphThreadId String    @unique @map("langgraph_thread_id") @db.VarChar(255)
  title             String?   @db.VarChar(255)
  isLatest          Boolean?  @default(false) @map("is_latest")
  createdAt         DateTime? @default(now()) @map("created_at") @db.Timestamptz(6)
  lastMessageAt     DateTime? @default(now()) @map("last_message_at") @db.Timestamptz(6)
  project           projects  @relation("ProjectToThreads", fields: [projectId], references: [id], onDelete: Cascade)

  @@map("project_threads")
  @@index([langgraphThreadId], map: "idx_project_threads_langgraph_id")
  @@index([projectId, isLatest], map: "idx_project_threads_latest")
  @@index([projectId], map: "idx_project_threads_project_id")
}
```

## Benefits

1. **NextAuth standard** - Uses the recommended approach from NextAuth docs
2. **Type safety** - Prisma generates camelCase TypeScript interfaces  
3. **Database compatibility** - Database columns match OAuth provider conventions
4. **Maintainable** - Standard pattern that other developers will recognize
5. **Future-proof** - Compatible with NextAuth updates
