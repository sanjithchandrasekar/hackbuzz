const pdf = require('pdf-parse');
console.log('Type of pdf:', typeof pdf);
console.log('Is it a function?', typeof pdf === 'function');
console.log('Object keys:', Object.keys(pdf));
if (typeof pdf !== 'function') {
    console.log('pdf.default:', pdf.default);
}
