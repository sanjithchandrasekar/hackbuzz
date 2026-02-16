const { exec } = require('child_process');
const fs = require('fs');

exec('node -c src/server.js', (err, stdout, stderr) => {
    const result = `Error: ${err ? err.message : 'None'}\nStderr: ${stderr}\nStdout: ${stdout}`;
    fs.writeFileSync('syntax_result.txt', result);
});
