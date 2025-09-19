#!/bin/bash
# Database migration and introspection script
# Usage: npm run db:migrate

set -e

echo "🗄️  Running Dbmate migrations..."
dbmate up

echo "🔍 Introspecting database schema into Prisma..."
npx prisma db pull

echo "⚡ Generating Prisma Client..."
npx prisma generate

echo "✅ Database migration and Prisma client generation complete!"
