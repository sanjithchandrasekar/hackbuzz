const { Pool } = require('pg');

const pool = new Pool({
    connectionString: 'postgresql://postgres:kPKD7T6mDsVn6b7j@db.fltnmqmbxymjaxwzzmlx.supabase.co:5432/postgres',
    ssl: { rejectUnauthorized: false }
});

async function migrate() {
    try {
        const client = await pool.connect();
        console.log('\n✅ Connected to Supabase database\n');

        const migrations = [
            'ALTER TABLE students ADD COLUMN IF NOT EXISTS is_online BOOLEAN DEFAULT FALSE',
            'ALTER TABLE students ADD COLUMN IF NOT EXISTS proximity VARCHAR(50) DEFAULT NULL',
            'ALTER TABLE students ADD COLUMN IF NOT EXISTS last_beacon_rssi INTEGER DEFAULT NULL',
            'ALTER TABLE students ADD COLUMN IF NOT EXISTS last_online_at TIMESTAMP DEFAULT NULL',
            'CREATE INDEX IF NOT EXISTS idx_is_online ON students(is_online)',
            'CREATE INDEX IF NOT EXISTS idx_proximity ON students(proximity)'
        ];

        for (const sql of migrations) {
            try {
                await client.query(sql);
                console.log('✅ ' + sql.substring(0, 65) + '...');
            } catch (err) {
                if (!err.message.includes('already exists')) {
                    console.log('⚠️  ' + err.message.substring(0, 70));
                }
            }
        }

        const result = await client.query(
            `SELECT column_name, data_type 
             FROM information_schema.columns 
             WHERE table_name = 'students' 
             AND column_name IN ('is_online', 'proximity', 'last_beacon_rssi', 'last_online_at')
             ORDER BY ordinal_position DESC`
        );

        console.log('\n✅ Migration Complete!\n');
        if (result.rows.length === 4) {
            console.log('📊 New columns added:');
            result.rows.forEach(row => {
                console.log(`   • ${row.column_name} (${row.data_type})`);
            });
            console.log('\n✅ DATABASE READY FOR PROXIMITY DETECTION!\n');
        } else {
            console.log(`⚠️  Expected 4 new columns, found ${result.rows.length}`);
            console.log(result.rows);
        }

        await client.release();
        await pool.end();
        process.exit(0);

    } catch (error) {
        console.error('\n❌ Migration Error:', error.message);
        console.error('\nDetails:', error);
        process.exit(1);
    }
}

migrate();
