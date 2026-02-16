const { exec } = require('child_process');

console.log('Finding process on port 5000...');
exec('netstat -ano | findstr :5000', (err, stdout) => {
    if (err || !stdout) {
        console.log('No process found on port 5000.');
        return;
    }
    const lines = stdout.trim().split('\n');
    lines.forEach(line => {
        const parts = line.trim().split(/\s+/);
        const pid = parts[parts.length - 1];
        if (pid && !isNaN(pid)) {
            console.log(`Killing PID ${pid}...`);
            exec(`taskkill /F /PID ${pid}`, (kErr) => {
                if (kErr) console.error(`Failed to kill PID ${pid}:`, kErr.message);
                else console.log(`PID ${pid} killed successfully.`);
            });
        }
    });
});
