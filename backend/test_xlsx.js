
try {
    const xlsx = require('xlsx');
    console.log('XLSX LOADED OK: ' + typeof xlsx);
} catch (e) {
    console.log('XLSX MISSING: ' + e.message);
}
