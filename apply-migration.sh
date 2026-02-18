#!/bin/bash
# Database Migration: Add proximity tracking fields to students table
# Run this on your production Supabase database

echo "Applying proximity detection migration..."
echo "This adds is_online, proximity, last_beacon_rssi, last_online_at columns"
echo ""

# Using psql - adjust DATABASE_URL for your environment
psql $DATABASE_URL << EOF

-- Add columns for proximity tracking and online status
ALTER TABLE students ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT FALSE;
ALTER TABLE students ADD COLUMN IF NOT EXISTS proximity VARCHAR(50) DEFAULT NULL;
ALTER TABLE students ADD COLUMN IF NOT EXISTS last_beacon_rssi INTEGER DEFAULT NULL;
ALTER TABLE students ADD COLUMN IF NOT EXISTS last_online_at TIMESTAMP DEFAULT NULL;

-- Add indexes for performance
CREATE INDEX IF NOT EXISTS idx_is_online ON students(is_online);
CREATE INDEX IF NOT EXISTS idx_proximity ON students(proximity);
CREATE INDEX IF NOT EXISTS idx_last_online_at ON students(last_online_at);

-- Verify columns were created
\d students

-- Show affected columns
SELECT column_name, data_type, is_nullable 
FROM information_schema.columns 
WHERE table_name = 'students' AND column_name IN ('is_online', 'proximity', 'last_beacon_rssi', 'last_online_at')
ORDER BY ordinal_position DESC;

EOF

echo "✅ Migration completed!"
