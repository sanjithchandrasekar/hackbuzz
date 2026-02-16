const fs = require('fs');
const path = 'd:\\Attendance1\\mysql';
try {
    const stats = fs.statSync(path);
    console.log(`File: ${path}`);
    console.log(`Size: ${stats.size} bytes`);
    console.log(`Is File: ${stats.isFile()}`);
    console.log(`Is Directory: ${stats.isDirectory()}`);

    if (stats.size > 0) {
        const fd = fs.openSync(path, 'r');
        const buffer = Buffer.alloc(100);
        const bytesRead = fs.readSync(fd, buffer, 0, 100, 0);
        console.log(`First 100 bytes (text): ${buffer.toString('utf8', 0, bytesRead)}`);
        fs.closeSync(fd);
    }
} catch (e) {
    console.error(`Error: ${e.message}`);
}
