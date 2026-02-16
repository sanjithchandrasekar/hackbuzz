const dns = require('dns');

console.log('--- DNS DIAGNOSTIC ---');

// 1. Check Google (Baseline)
dns.lookup('google.com', (err, address, family) => {
    if (err) console.error('❌ Google Lookup Failed:', err.code);
    else console.log('✅ Google Resolved:', address);
});

// 2. Check Supabase Host
const host = 'db.udfphsvzhigupkhdagyx.supabase.co';
dns.lookup(host, (err, address, family) => {
    if (err) {
        console.error(`❌ Supabase Lookup Failed (${host}):`, err.code);
        console.log('\n--- DIAGNOSIS ---');
        if (err.code === 'ENOTFOUND') {
            console.log('The domain does not exist. This implies the PROJECT ID (udfphsvzhigupkhdagyx) is incorrect.');
        } else {
            console.log('Network/DNS Error.');
        }
    } else {
        console.log(`✅ Supabase Resolved:`, address);
    }
});
