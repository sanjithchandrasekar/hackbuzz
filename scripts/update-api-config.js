/**
 * Script to update remaining frontend files to use centralized API config
 * Run this before deploying to production
 */

const fs = require('fs');
const path = require('path');

const filesToUpdate = [
    'web-dashboard/src/pages/StudentTimetableSetup.jsx',
    'web-dashboard/src/pages/StudentDatabase.jsx',
    'web-dashboard/src/pages/FacultyLogin.jsx',
    'web-dashboard/src/pages/FacultyDashboard.jsx',
    'web-dashboard/src/pages/CreateStudent.jsx',
    'web-dashboard/src/pages/CreateFaculty.jsx'
];

const oldPattern = /const API_BASE = window\.location\.hostname === 'localhost' \? 'http:\/\/localhost:3001\/api' : '\/api';/g;
const importToAdd = "import API_BASE from '../config/api';";

console.log('🔄 Updating remaining frontend files to use centralized API config...\n');

filesToUpdate.forEach(filePath => {
    const fullPath = path.join(__dirname, '..', filePath);
    
    if (!fs.existsSync(fullPath)) {
        console.log(`⚠️  File not found: ${filePath}`);
        return;
    }
    
    let content = fs.readFileSync(fullPath, 'utf8');
    let updated = false;
    
    // Check if API_BASE is defined locally
    if (content.includes("const API_BASE = window.location.hostname === 'localhost'")) {
        // Remove the local API_BASE definition
        content = content.replace(oldPattern, '');
        
        // Add import if not already present
        if (!content.includes("import API_BASE from '../config/api'")) {
            // Find the last import statement
            const lines = content.split('\n');
            let lastImportIndex = -1;
            
            for (let i = 0; i < lines.length; i++) {
                if (lines[i].startsWith('import ')) {
                    lastImportIndex = i;
                }
            }
            
            if (lastImportIndex !== -1) {
                lines.splice(lastImportIndex + 1, 0, importToAdd);
                content = lines.join('\n');
            }
        }
        
        fs.writeFileSync(fullPath, content, 'utf8');
        console.log(`✅ Updated: ${filePath}`);
        updated = true;
    } else {
        console.log(`ℹ️  Skipped: ${filePath} (already updated or no API_BASE found)`);
    }
});

console.log('\n✨ Done! All files updated.');
console.log('📝 Remember to update the backend URL in web-dashboard/src/config/api.js before deploying!');
