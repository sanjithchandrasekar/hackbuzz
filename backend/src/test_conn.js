const { Client } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });

async function testConnection() {
    console.log('Testing connection to:', process.env.DATABASE_URL.split('@')[1]);

    // Test 1: Current URL
    const client1 = new Client({
        connectionString: process.env.DATABASE_URL,
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 5000
    });

    try {
        console.log('Attempting connection with Port 6543 (Pooler)...');
        await client1.connect();
        console.log('✅ Port 6543 works!');
        await client1.end();
    } catch (err) {
        console.error('❌ Port 6543 failed:', err.message);

        // Test 2: Try direct connection on 5432
        const directUrl = process.env.DATABASE_URL
            .replace('aws-1-ap-southeast-1.pooler.supabase.com:6543', 'db.udfphsvzhigupkhdagyx.supabase.co:5432')
            .split('?')[0];

        console.log('\nAttempting direct connection with Port 5432...');
        console.log('Trying URL:', directUrl.split('@')[1]);

        const client2 = new Client({
            connectionString: directUrl,
            ssl: { rejectUnauthorized: false },
            connectionTimeoutMillis: 5000
        });

        try {
            await client2.connect();
            console.log('✅ Port 5432 works! You should update your .env to use this.');
            await client2.end();
        } catch (err2) {
            console.error('❌ Port 5432 also failed:', err2.message);
            console.log('\nPossible causes:');
            console.log('1. Your IP is not whitelisted in Supabase (Check Project Settings > Network Restraints)');
            console.log('2. Your internet connection is blocking database ports.');
            console.log('3. The password in .env might be incorrect.');
        }
    }
}

testConnection();
