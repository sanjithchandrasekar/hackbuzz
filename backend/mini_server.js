const fs = require('fs');
fs.writeFileSync('mini_startup.log', 'Starting mini server...\n');
try {
    const express = require('express');
    const app = express();
    app.get('/', (req, res) => res.send('Hello World'));
    app.listen(3002, () => {
        fs.appendFileSync('mini_startup.log', 'Mini server listening on 3002\n');
        console.log('Mini server listening on 3002');
    });
} catch (e) {
    fs.appendFileSync('mini_startup.log', 'Error: ' + e.message + '\n');
}
