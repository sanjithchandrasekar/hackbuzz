const { execSync } = require('child_process');

try {
    const stdout = execSync('netstat -ano | findstr :3001').toString();
    const lines = stdout.split('\n');
    for (const line of lines) {
        const parts = line.trim().split(/\s+/);
        if (parts.length > 4 && parts[1].includes(':3001')) {
            const pid = parts[parts.length - 1];
            console.log(`Killing PID ${pid} on port 3001`);
            try {
                execSync(`taskkill /F /PID ${pid}`);
            } catch (e) {
                console.error(`Failed to kill ${pid}: ${e.message}`);
            }
        }
    }
} catch (e) {
    console.log("Port 3001 probably free.");
}
