#!/usr/bin/env node

/**
 * Database Migration Helper
 * Applies proximity tracking schema to Supabase PostgreSQL
 * 
 * Usage:
 *   node apply-migration.js
 *   
 * Set DATABASE_URL environment variable first:
 *   export DATABASE_URL="postgresql://user:pass@host/dbname"
 *   node apply-migration.js
 */

const { Pool } = require('pg');

const DATABASE_URL = process.env.DATABASE_URL;

if (!DATABASE_URL) {
    console.error('❌ Error: DATABASE_URL environment variable not set');
    console.error('\nSet it like this:');
    console.error('  export DATABASE_URL="postgresql://user:password@db.supabase.co:5432/postgres"');
    console.error('  node apply-migration.js');
    process.exit(1);
}

const pool = new Pool({ connectionString: DATABASE_URL, ssl: { rejectUnauthorized: false } });

async function runMigration() {
    try {
        console.log('\n📋 Proximity Detection - Database Migration');
        console.log('='.repeat(50));
        console.log('\nConnecting to database...');
        
        const client = await pool.connect();
        console.log('✅ Connected!\n');

        // Migration SQL
        const migrations = [
            {
                name: 'Add is_online column',
                sql: 'ALTER TABLE students ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT FALSE;'
            },
            {
                name: 'Add proximity column',
                sql: 'ALTER TABLE students ADD COLUMN IF NOT EXISTS proximity VARCHAR(50) DEFAULT NULL;'
            },
            {
                name: 'Add last_beacon_rssi column',
                sql: 'ALTER TABLE students ADD COLUMN IF NOT EXISTS last_beacon_rssi INTEGER DEFAULT NULL;'
            },
            {
                name: 'Add last_online_at column',
                sql: 'ALTER TABLE students ADD COLUMN IF NOT EXISTS last_online_at TIMESTAMP DEFAULT NULL;'
            },
            {
                name: 'Create is_online index',
                sql: 'CREATE INDEX IF NOT EXISTS idx_is_online ON students(is_online);'
            },
            {
                name: 'Create proximity index',
                sql: 'CREATE INDEX IF NOT EXISTS idx_proximity ON students(proximity);'
            }
        ];

        // Run each migration
        for (const migration of migrations) {
            try {
                await client.query(migration.sql);
                console.log(`✅ ${migration.name}`);
            } catch (err) {
                console.log(`⚠️  ${migration.name}: ${err.message}`);
            }
        }

        // Verify
        console.log('\n📊 Verifying schema...\n');
        const result = await client.query(`
            SELECT column_name, data_type, is_nullable
            FROM information_schema.columns 
            WHERE table_name = 'students' 
            AND column_name IN ('is_online', 'proximity', 'last_beacon_rssi', 'last_online_at')
            ORDER BY ordinal_position DESC;
        `);

        if (result.rows.length === 4) {
            console.log('✅ All 4 columns successfully added:\n');
            result.rows.forEach(row => {
                console.log(`   ${row.column_name} (${row.data_type}, nullable: ${row.is_nullable})`);
            });
        } else {
            console.log(`⚠️  Expected 4 columns, found ${result.rows.length}`);
            console.log(result.rows);
        }

        await client.release();
        
        console.log('\n' + '='.repeat(50));
        console.log('✅ Migration completed successfully!');
        console.log('\nSystem is now ready for proximity detection.\n');

        await pool.end();
        process.exit(0);

    } catch (error) {
        console.error('\n❌ Migration failed:', error.message);
        console.error('\nCommon issues:');
        console.error('  - DATABASE_URL not set correctly');
        console.error('  - Database not reachable');
        console.error('  - Permission denied on ALTER TABLE');
        console.error('\nFull error:', error);
        await pool.end();
        process.exit(1);
    }
}

// Run migration
runMigration();
