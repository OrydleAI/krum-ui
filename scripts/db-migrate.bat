@echo off
REM Database migration and introspection script for Windows
REM Usage: npm run db:migrate

echo 🗄️  Running Dbmate migrations...
dbmate --env-file .env.local up
if %errorlevel% neq 0 exit /b %errorlevel%

echo 🔍 Introspecting database schema into Prisma...
npx prisma db pull
if %errorlevel% neq 0 exit /b %errorlevel%

echo ⚡ Generating Prisma Client...
npx prisma generate
if %errorlevel% neq 0 exit /b %errorlevel%

echo ✅ Database migration and Prisma client generation complete!
