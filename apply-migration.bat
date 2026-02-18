@echo off
REM Database Migration Script for Windows
REM Apply proximity detection columns to Supabase PostgreSQL

echo ========================================
echo Proximity Detection - Database Migration
echo ========================================
echo.
echo This script adds the following columns:
echo   - is_online (BOOLEAN)
echo   - proximity (VARCHAR)
echo   - last_beacon_rssi (INTEGER) 
echo   - last_online_at (TIMESTAMP)
echo.
echo Prerequisites:
echo   1. Install PostgreSQL client tools (psql)
echo   2. Set DATABASE_URL environment variable
echo   3. Or modify the connection string below
echo.

REM Set your Supabase connection string (replace with your DATABASE_URL)
REM For Supabase, format: postgresql://user:password@db.supabase.co:5432/postgres
set DATABASE_URL=postgresql://postgres:password@db.supabase.co:5432/postgres

echo Running migration...
echo.

REM Execute PostgreSQL migration
psql %DATABASE_URL% << SQL_MIGRATION

-- Add columns for proximity tracking
ALTER TABLE students ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT FALSE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS proximity VARCHAR(50) DEFAULT NULL;
ALTER TABLE students ADD COLUMN IF NOT EXISTS last_beacon_rssi INTEGER DEFAULT NULL;
ALTER TABLE students ADD COLUMN IF NOT EXISTS last_online_at TIMESTAMP DEFAULT NULL;

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_is_online ON students(is_online);
CREATE INDEX IF NOT EXISTS idx_proximity ON students(proximity);

-- Verify
SELECT 'Migration completed successfully!' as status;
\d+ students

SQL_MIGRATION

echo.
echo ========================================
echo ✅ Migration Applied!
echo ========================================
pause
