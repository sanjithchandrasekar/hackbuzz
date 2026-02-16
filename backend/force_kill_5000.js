const { exec } = require('child_process');

console.log('Searching for processes on port 5000...');

exec('netstat -ano | findstr :5000', (err, stdout) => {
    if (err || !stdout) {
        console.log('No process found on port 5000.');
        return;
    }

    const lines = stdout.trim().split('\n');
    const pids = new Set();

    lines.forEach(line => {
        // Line format: TCP    0.0.0.0:5000           0.0.0.0:0              LISTENING       1234
        const parts = line.trim().split(/\s+/);
        const pid = parts[parts.length - 1];

        // Ensure it's a valid PID and not 0
        if (pid && !isNaN(pid) && pid !== '0') {
            pids.add(pid);
        }
    });

    if (pids.size === 0) {
        console.log('No valid PIDs found on port 5000.');
        return;
    }

    pids.forEach(pid => {
        console.log(`Attempting to kill PID: ${pid}`);
        exec(`taskkill /F /PID ${pid}`, (kErr, kStdout, kStderr) => {
            if (kErr) {
                console.error(`Error killing PID ${pid}: ${kStderr || kErr.message}`);
            } else {
                console.log(`Successfully killed PID ${pid}`);
            }
        });
    });
});
