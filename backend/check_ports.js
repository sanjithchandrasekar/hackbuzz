const net = require('net');

function checkPort(host, port) {
    return new Promise((resolve) => {
        const socket = new net.Socket();
        socket.setTimeout(3000);
        socket.on('connect', () => {
            console.log(`✅ ${host}:${port} is REACHABLE`);
            socket.destroy();
            resolve(true);
        });
        socket.on('timeout', () => {
            console.log(`❌ ${host}:${port} TIMED OUT`);
            socket.destroy();
            resolve(false);
        });
        socket.on('error', (err) => {
            console.log(`❌ ${host}:${port} ERROR: ${err.message}`);
            resolve(false);
        });
        socket.connect(port, host);
    });
}

async function run() {
    console.log('--- NETWORK PORT CHECK ---');
    await checkPort('google.com', 80);
    await checkPort('google.com', 443);
    await checkPort('db.udfphsvzhigupkhdagyx.supabase.co', 5432);
    await checkPort('db.udfphsvzhigupkhdagyx.supabase.co', 6543);
    await checkPort('8.8.8.8', 53); // DNS check
}

run();
