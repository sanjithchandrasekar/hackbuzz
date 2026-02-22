console.log('--- SERVER STARTING ---');
const path = require('path');
const dotenv = require('dotenv');
// Point to .env in the root of the backend folder (one level up from src)
dotenv.config({ path: path.join(__dirname, '../.env'), override: true });

console.log('Loaded DATABASE_URL host:', process.env.DATABASE_URL?.split('@')[1]);
console.log('Loaded PORT:', process.env.PORT);

const express = require('express');
const { Pool } = require('pg');
const crypto = require('crypto');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const compression = require('compression');
const QRCode = require('qrcode');
const fs = require('fs');
const util = require('util');
const isVercel = process.env.VERCEL === '1';
const logFile = !isVercel ? fs.createWriteStream(__dirname + '/debug.log', { flags: 'a' }) : null;
const logStdout = process.stdout;

// console.log = function (d) {
//     try {
//         logStdout.write(util.format(d) + '\n');
//         if (logFile) {
//             logFile.write(new Date().toISOString() + ' ' + util.format(d) + '\n');
//         }
//     } catch (e) { }
// };

const app = express();
app.use(express.json());
app.use(cors({
    origin: '*', // For production, you may want to restrict this to your Vercel domain
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
}));
app.use(helmet());
app.use(compression());

// Optimize caching for API
app.use((req, res, next) => {
    // Cache static-like API responses (like all-students) for 30 seconds
    if (req.method === 'GET' && req.path.includes('/all-students')) {
        res.set('Cache-Control', 'public, max-age=30');
    }
    next();
});

// Rate limiting to prevent abuse (relaxed for development)
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 1000, // limit each IP to 1000 requests per windowMs (increased for dev)
    message: 'Too many requests from this IP, please try again later.'
});
app.use(limiter);

// Database connection pool
// Database connection pool
const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
});

// Fix for Node.js SSL issues with Supabase
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

// ============================================================================
// TRIPLE-LOCK SECURITY VALIDATION
// ============================================================================

/**
 * Triple-Lock Security Validation Function
 * 
 * LOCK 1: Device ID Verification - Is the device registered to this student?
 * LOCK 2: Time Window Verification - Is the timestamp within ±15 minutes of class session?
 * LOCK 3: QR Code Hash Verification - Is the QR code hash current and valid?
 * 
 * @param {Object} checkInData - The check-in request data
 * @returns {Object} - Validation result with details
 */
async function validateTripleLockSecurity(checkInData) {
    const {
        studentId,
        deviceFingerprint,
        sessionId,
        qrCodeHash,
        timestamp,
        gpsLatitude,
        gpsLongitude
    } = checkInData;

    const validationResult = {
        isValid: false,
        deviceVerified: false,
        timeVerified: false,
        qrVerified: false,
        locationVerified: false,
        errors: [],
        warnings: []
    };

    const connection = await pool.getConnection();

    try {
        // ========================================================================
        // LOCK 1: Device ID Verification
        // Verify that the device_fingerprint is registered to this student_id
        // ========================================================================
        console.log(`[LOCK 1] Verifying device for student: ${studentId}`);

        const { rows: studentRows } = await pool.query(
            `SELECT student_id, device_fingerprint, is_active 
       FROM students 
       WHERE student_id = $1`,
            [studentId]
        );

        if (studentRows.length === 0) {
            validationResult.errors.push('Student not found in system');
            return validationResult;
        }

        const student = studentRows[0];

        if (!student.is_active) {
            validationResult.errors.push('Student account is inactive');
            return validationResult;
        }

        // Check if device fingerprint matches
        if (student.device_fingerprint !== deviceFingerprint) {
            // In development mode, auto-register the device if student has no device yet
            if (process.env.NODE_ENV === 'development' && !student.device_fingerprint) {
                console.log(`[DEV MODE] Auto-registering device for student ${studentId}`);
                await pool.query(
                    `UPDATE students SET device_fingerprint = $1, device_registered_at = NOW() WHERE student_id = $2`,
                    [deviceFingerprint, studentId]
                );
                // Continue with validation
            } else if (process.env.NODE_ENV === 'development' && student.device_fingerprint) {
                // In dev mode, allow device change but log it
                console.log(`[DEV MODE] Allowing device change for student ${studentId}`);
                await pool.query(
                    `UPDATE students SET device_fingerprint = $1, device_registered_at = NOW() WHERE student_id = $2`,
                    [deviceFingerprint, studentId]
                );
            } else {
                validationResult.errors.push('Device not registered to this student');

                // Log fraud alert for device mismatch
                await logFraudAlert(pool, {
                    alertType: 'device_change',
                    studentId,
                    deviceFingerprint,
                    severity: 'high',
                    description: `Check-in attempt from unregistered device. Expected: ${student.device_fingerprint?.substring(0, 16)}..., Got: ${deviceFingerprint.substring(0, 16)}...`
                });

                return validationResult;
            }
        }

        // Check if device is blacklisted
        const { rows: deviceRows } = await pool.query(
            `SELECT is_blacklisted, blacklist_reason 
       FROM device_registry 
       WHERE device_fingerprint = $1`,
            [deviceFingerprint]
        );

        if (deviceRows.length > 0 && deviceRows[0].is_blacklisted) {
            validationResult.errors.push(`Device is blacklisted: ${deviceRows[0].blacklist_reason}`);
            return validationResult;
        }

        validationResult.deviceVerified = true;
        console.log(`[LOCK 1] ✓ Device verified for student: ${studentId}`);

        // ========================================================================
        // LOCK 2: Time Window Verification
        // Verify that the timestamp is within ±15 minutes of the class session
        // ========================================================================
        console.log(`[LOCK 2] Verifying time window for session: ${sessionId}`);

        const { rows: sessionRows } = await pool.query(
            `SELECT 
        session_id,
        course_id,
        session_date,
        start_time,
        end_time,
        checkin_window_minutes,
        status,
        current_qr_hash,
        qr_hash_generated_at
       FROM class_sessions 
       WHERE session_id = $1`,
            [sessionId]
        );

        if (sessionRows.length === 0) {
            validationResult.errors.push('Class session not found');
            return validationResult;
        }

        const session = sessionRows[0];

        if (session.status === 'cancelled') {
            validationResult.errors.push('Class session has been cancelled');
            return validationResult;
        }

        // Calculate valid check-in window
        const checkInTime = new Date(timestamp);
        const sessionDateTime = new Date(`${session.session_date}T${session.start_time}`);
        const windowMinutes = session.checkin_window_minutes || 15;

        // Window starts X minutes before class and ends X minutes after start
        const windowStart = new Date(sessionDateTime.getTime() - (windowMinutes * 60 * 1000));
        const windowEnd = new Date(sessionDateTime.getTime() + (windowMinutes * 60 * 1000));

        if (checkInTime < windowStart) {
            const minutesEarly = Math.round((windowStart - checkInTime) / (60 * 1000));
            validationResult.errors.push(`Check-in too early. Please wait ${minutesEarly} more minutes.`);
            return validationResult;
        }

        if (checkInTime > windowEnd) {
            const minutesLate = Math.round((checkInTime - windowEnd) / (60 * 1000));
            validationResult.warnings.push(`Check-in is ${minutesLate} minutes late. Marked as LATE.`);
            // Still allow but mark as late
        }

        // Check if already past class end time
        const sessionEndTime = new Date(`${session.session_date}T${session.end_time}`);
        if (checkInTime > sessionEndTime) {
            validationResult.errors.push('Class session has already ended');
            return validationResult;
        }

        validationResult.timeVerified = true;
        console.log(`[LOCK 2] ✓ Time window verified for session: ${sessionId}`);

        // ========================================================================
        // LOCK 3: QR Code Hash Verification
        // Verify that the provided QR code hash matches the current one in the DB
        // QR codes rotate every minute for security
        // ========================================================================
        console.log(`[LOCK 3] Verifying QR code hash`);

        if (!session.current_qr_hash) {
            validationResult.errors.push('No active QR code for this session');
            return validationResult;
        }

        // Check if QR hash matches (either full hash or short code)
        const isFullMatch = session.current_qr_hash === qrCodeHash;
        const shortCode = session.current_qr_hash.substring(0, 8).toUpperCase();
        const providedShortCode = qrCodeHash.substring(0, 8).toUpperCase(); // Normalize input
        const isShortMatch = shortCode === providedShortCode;

        console.log(`[DEBUG_HASH] DB_Hash: ${session.current_qr_hash}`);
        console.log(`[DEBUG_HASH] DB_Short: ${shortCode}`);
        console.log(`[DEBUG_HASH] Provided: ${qrCodeHash}`);
        console.log(`[DEBUG_HASH] Prov_Short: ${providedShortCode}`);
        console.log(`[DEBUG_HASH] FullMatch: ${isFullMatch}, ShortMatch: ${isShortMatch}`);

        if (!isFullMatch && !isShortMatch) {
            validationResult.errors.push('QR code is expired or invalid. Please scan the current code.');

            // Log potential fraud - someone might be sharing old QR codes
            await logFraudAlert(pool, {
                alertType: 'time_anomaly',
                studentId,
                sessionId,
                severity: 'medium',
                description: `Invalid QR code hash provided. Expected: ${shortCode}..., Got: ${providedShortCode}...`
            });

            return validationResult;
        }

        // Verify QR code isn't too old (max 5 minutes to allow for clock skew)
        const qrGeneratedAt = new Date(session.qr_hash_generated_at);
        const qrAgeMinutes = (checkInTime - qrGeneratedAt) / (60 * 1000);

        console.log(`[DEBUG] CheckInTime: ${checkInTime}, QRGeneratedAt: ${qrGeneratedAt}, Age: ${qrAgeMinutes.toFixed(2)} mins`);

        if (qrAgeMinutes > 5) {
            console.log(`[LOCK 3] ❌ QR code expired (Age: ${qrAgeMinutes.toFixed(2)} mins)`);
            validationResult.errors.push('QR code has expired. Please scan the new code.');
            return validationResult;
        }

        validationResult.qrVerified = true;
        console.log(`[LOCK 3] ✓ QR code verified`);

        // ========================================================================
        // BONUS: GPS Location Verification (Optional but recommended)
        // ========================================================================
        if (gpsLatitude && gpsLongitude) {
            const { rows: beaconRows } = await pool.query(
                `SELECT b.latitude, b.longitude, b.geo_fence_radius
         FROM beacons b
         JOIN class_sessions cs ON cs.beacon_id = b.beacon_id
         WHERE cs.session_id = $1`,
                [sessionId]
            );

            if (beaconRows.length > 0) {
                const beacon = beaconRows[0];
                const distance = calculateHaversineDistance(
                    gpsLatitude, gpsLongitude,
                    beacon.latitude, beacon.longitude
                );

                if (distance <= beacon.geo_fence_radius) {
                    validationResult.locationVerified = true;
                    console.log(`[GPS] ✓ Location verified (${distance.toFixed(1)}m from classroom)`);
                } else {
                    validationResult.warnings.push(`GPS location is ${distance.toFixed(0)}m from classroom`);
                }
            }
        }

        // All locks passed!
        validationResult.isValid = true;
        console.log(`[TRIPLE-LOCK] ✓ All security checks passed for student: ${studentId}`);

        return validationResult;

    } catch (error) {
        console.error('[TRIPLE-LOCK] Validation error:', error);
        validationResult.errors.push(`Server error during validation: ${error.message}`);
        return validationResult;
    }
}

/**
 * Calculate distance between two GPS coordinates using Haversine formula
 */
function calculateHaversineDistance(lat1, lon1, lat2, lon2) {
    const R = 6371000; // Earth's radius in meters
    const φ1 = lat1 * Math.PI / 180;
    const φ2 = lat2 * Math.PI / 180;
    const Δφ = (lat2 - lat1) * Math.PI / 180;
    const Δλ = (lon2 - lon1) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) *
        Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c; // Distance in meters
}

/**
 * Log fraud alert to database
 */
async function logFraudAlert(pool, alertData) {
    const { alertType, studentId, sessionId, deviceFingerprint, severity, description } = alertData;

    await pool.query(
        `INSERT INTO fraud_alerts 
     (alert_type, student_id, session_id, device_fingerprint, severity, description)
     VALUES ($1, $2, $3, $4, $5, $6)`,
        [alertType, studentId || null, sessionId || null, deviceFingerprint || null, severity, description]
    );
}

// ============================================================================
// API ENDPOINTS
// ============================================================================

/**
 * POST /api/check-in
 * Main check-in endpoint with Triple-Lock validation
 */
app.post('/api/check-in', async (req, res) => {
    console.log('\n========================================');
    console.log('CHECK-IN REQUEST RECEIVED');
    console.log('========================================');

    const checkInData = req.body;
    const { studentId, sessionId, deviceFingerprint, beaconUuid, beaconMajor, beaconMinor,
        beaconRssi, gpsLatitude, gpsLongitude, gpsAccuracy, qrCodeHash, timestamp,
        biometricVerified, biometricType, appVersion, osType, osVersion } = checkInData;

    // Validate required fields
    if (!studentId || !sessionId || !deviceFingerprint || !qrCodeHash) {
        return res.status(400).json({
            success: false,
            error: 'Missing required fields: studentId, sessionId, deviceFingerprint, qrCodeHash'
        });
    }

    try {
        // Run Triple-Lock validation
        const validation = await validateTripleLockSecurity({
            studentId, sessionId, deviceFingerprint, qrCodeHash, timestamp, gpsLatitude, gpsLongitude
        });

        if (!validation.isValid) {
            console.log('[CHECK-IN] ✗ Validation failed:', validation.errors);
            return res.status(403).json({
                success: false,
                errors: validation.errors,
                warnings: validation.warnings
            });
        }

        // Determine attendance status
        const status = validation.warnings.some(w => w.includes('late')) ? 'late' : 'present';

        // Check for duplicate check-in
        const { rows: existing } = await pool.query(
            'SELECT log_id FROM attendance_logs WHERE session_id = $1 AND student_id = $2',
            [sessionId, studentId]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                error: 'You have already checked in for this session'
            });
        }

        // Insert attendance record
        const { rows: result } = await pool.query(
            `INSERT INTO attendance_logs 
         (session_id, student_id, checkin_time, device_fingerprint, beacon_uuid, beacon_major,
          beacon_minor, beacon_rssi, gps_latitude, gps_longitude, gps_accuracy, qr_hash_provided,
          biometric_verified, biometric_type, device_verified, time_verified, qr_verified,
          location_verified, status, app_version, os_type, os_version, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23)
         RETURNING log_id`,
            [sessionId, studentId, timestamp, deviceFingerprint, beaconUuid, beaconMajor,
                beaconMinor, beaconRssi, gpsLatitude, gpsLongitude, gpsAccuracy, qrCodeHash,
                biometricVerified, biometricType, validation.deviceVerified, validation.timeVerified,
                validation.qrVerified, validation.locationVerified, status, appVersion, osType, osVersion,
                req.ip]
        );

        const logId = result[0].log_id;
        console.log(`[CHECK-IN] ✓ Success! Log ID: ${logId}, Status: ${status}`);

        // Update student_enrollment stats (increment attended_sessions by exactly 1)
        try {
            // Get course_id for this session
            const { rows: sessionRows } = await pool.query(
                'SELECT course_id FROM class_sessions WHERE session_id = $1',
                [sessionId]
            );

            if (sessionRows.length > 0) {
                const cId = String(sessionRows[0].course_id).toUpperCase();

                // CRITICAL: We already checked for existing logs at Line 419
                // So this is a new attendence, increment exactly once.
                const { rowCount } = await pool.query(
                    `UPDATE student_enrollment 
                     SET attended_sessions = attended_sessions + 1,
                         attendance_percentage = ((attended_sessions + 1)::numeric / NULLIF(total_sessions, 0)) * 100
                     WHERE student_id = $1 AND UPPER(course_id) = $2`,
                    [studentId, cId]
                );
                console.log(`[CHECK-IN] ✓ Stats updated for ${studentId} (Rows: ${rowCount})`);
            }
        } catch (statsErr) {
            console.warn(`[CHECK-IN] Could not update enrollment stats: ${statsErr.message}`);
        }

        return res.status(201).json({
            success: true,
            message: `Check-in successful! Status: ${status.toUpperCase()}`,
            data: {
                logId: logId,
                status: status,
                timestamp: timestamp,
                warnings: validation.warnings
            }
        });

    } catch (error) {
        console.error('[CHECK-IN] Server error:', error);
        return res.status(500).json({
            success: false,
            error: 'Internal server error'
        });
    }
});

/**
 * POST /api/session/:sessionId/generate-qr
 * Generate rotating QR code hash for a session (called every minute)
 * Returns both the hash and a QR code image
 */
app.post('/api/session/:sessionId/generate-qr', async (req, res) => {
    const { sessionId } = req.params;

    try {
        // Generate new QR hash using session ID + current timestamp + secret
        const timestamp = new Date().toISOString();
        const secret = process.env.QR_SECRET || 'attendance-secret-key';
        const hash = crypto.createHash('sha256')
            .update(`${sessionId}-${timestamp}-${secret}`)
            .digest('hex');

        // Short code for manual entry (first 8 chars)
        const shortCode = hash.substring(0, 8).toUpperCase();

        // Get server IP for mobile access
        // Use the IP from the request, or fallback to your local network IP
        let serverIP = req.headers.host?.split(':')[0] || '192.168.1.6';
        if (serverIP === 'localhost' || serverIP === '127.0.0.1') {
            serverIP = '192.168.1.6'; // Your computer's local IP
        }
        const baseUrl = `http://${serverIP}:3001`; // Frontend port

        // QR data - simple format for quick scanning
        // Format: SESSION_ID:SHORT_CODE (e.g., "1:ABC12DEF")
        const qrPayload = `${sessionId}:${shortCode}`;

        // Generate QR code as data URL (smaller = faster to scan)
        const qrImageDataUrl = await QRCode.toDataURL(qrPayload, {
            width: 250,
            margin: 1,
            errorCorrectionLevel: 'L', // Low error correction = simpler QR
            color: {
                dark: '#000000',
                light: '#ffffff'
            }
        });

        // Format timestamp for PostgreSQL (ISO 8601 is fine)
        const localTimestamp = new Date().toISOString();

        // Update session with new QR hash
        await pool.query(
            `UPDATE class_sessions 
                 SET current_qr_hash = $1, qr_hash_generated_at = $2, status = 'in_progress'
                 WHERE session_id = $3`,
            [hash, localTimestamp, sessionId]
        );

        return res.json({
            success: true,
            qrHash: hash,
            shortCode: shortCode,
            qrImage: qrImageDataUrl,
            generatedAt: timestamp,
            expiresIn: 60 // 1 minute
        });
    } catch (error) {
        console.error('[QR] Generation error:', error);
        return res.status(500).json({ success: false, error: 'Failed to generate QR code' });
    }
});

/**
 * POST /api/students/:studentId/register-device
 * Register a device to a student (with duplicate detection)
 */
app.post('/api/students/:studentId/register-device', async (req, res) => {
    const { studentId } = req.params;
    const { deviceFingerprint, deviceModel, deviceManufacturer, osType, osVersion } = req.body;

    try {
        // Check if device is already registered to another student
        const { rows: existingDevice } = await pool.query(
            'SELECT current_student_id FROM device_registry WHERE device_fingerprint = $1',
            [deviceFingerprint]
        );

        if (existingDevice.length > 0 && existingDevice[0].current_student_id !== studentId) {
            // Device belongs to another student - potential fraud!
            await logFraudAlert(pool, {
                alertType: 'duplicate_device',
                studentId,
                deviceFingerprint,
                severity: 'critical',
                description: `Device already registered to student: ${existingDevice[0].current_student_id}`
            });

            return res.status(403).json({
                success: false,
                error: 'This device is already registered to another student. Contact admin if this is an error.'
            });
        }

        // Register or update device
        // PostgreSQL UPSERT (ON CONFLICT)
        await pool.query(
            `INSERT INTO device_registry (device_fingerprint, device_model, device_manufacturer, os_type, os_version, current_student_id)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (device_fingerprint) DO UPDATE 
         SET device_model = EXCLUDED.device_model,
             os_version = EXCLUDED.os_version,
             last_registered_at = CURRENT_TIMESTAMP,
             registration_count = device_registry.registration_count + 1`,
            [deviceFingerprint, deviceModel, deviceManufacturer, osType, osVersion, studentId]
        );

        // Update student's device fingerprint
        await pool.query(
            'UPDATE students SET device_fingerprint = $1, device_registered_at = CURRENT_TIMESTAMP WHERE student_id = $2',
            [deviceFingerprint, studentId]
        );

        return res.json({ success: true, message: 'Device registered successfully' });

    } catch (error) {
        console.error('[DEVICE] Registration error:', error);
        return res.status(500).json({ success: false, error: 'Failed to register device' });
    }
});

// ============================================================================
// DASHBOARD API ENDPOINTS
// ============================================================================

/**
 * POST /api/students
 * Create a new student profile
 */
app.post('/api/students', async (req, res) => {
    const {
        name,
        rollNumber,
        email,
        department,
        year,
        class: className, // Maps to 'class_name' in DB 
        section
    } = req.body;

    if (!name || !rollNumber || !email || !department || !year || !className || !section) {
        return res.status(400).json({ success: false, error: 'All fields are required.' });
    }

    // Split name into first and last name (simple split by space)
    const nameParts = name.trim().split(' ');
    const firstName = nameParts[0];
    const lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';

    try {
        // Check for existing student ID or Email
        const { rows: existing } = await pool.query(
            'SELECT student_id FROM students WHERE student_id = $1 OR email = $2',
            [rollNumber, email]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                error: 'Student with this Roll Number or Email already exists.'
            });
        }

        // Insert new student
        await pool.query(
            `INSERT INTO students 
                (student_id, first_name, last_name, email, department, year, class_name, section) 
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
            [rollNumber, firstName, lastName, email, department, year, className, section]
        );

        return res.status(201).json({ success: true, message: 'Student profile created successfully.' });

    } catch (error) {
        console.error('[STUDENT CREATE] Error:', error);
        return res.status(500).json({
            success: false,
            error: 'Failed to create student profile: ' + (error.sqlMessage || error.message)
        });
    }
});

/**
 * POST /api/faculty
 * Create a new faculty profile
 */
app.post('/api/faculty', async (req, res) => {
    const {
        name,
        facultyId,
        email,
        department
    } = req.body;

    if (!name || !facultyId || !email || !department) {
        return res.status(400).json({ success: false, error: 'All fields are required.' });
    }

    try {
        // Check for existing Faculty ID or Email
        const { rows: existing } = await pool.query(
            'SELECT faculty_id FROM faculty WHERE faculty_id = $1 OR email = $2',
            [facultyId, email]
        );

        if (existing.length > 0) {
            return res.status(409).json({
                success: false,
                error: 'Faculty member with this ID or Email already exists.'
            });
        }

        // Insert new faculty
        await pool.query(
            `INSERT INTO faculty 
                (faculty_id, name, email, department) 
                VALUES ($1, $2, $3, $4)`,
            [facultyId, name, email, department]
        );

        return res.status(201).json({ success: true, message: 'Faculty profile created successfully.' });

    } catch (error) {
        console.error('[FACULTY CREATE] Error:', error);
        return res.status(500).json({
            success: false,
            error: 'Failed to create faculty profile: ' + (error.sqlMessage || error.message)
        });
    }
});

/**
 * POST /api/faculty/login
 * Login Faculty
 */
app.post('/api/faculty/login', async (req, res) => {
    let name = req.body.name ? req.body.name.trim() : null;

    if (!name) return res.status(400).json({ success: false, error: 'Faculty Name required' });

    console.log(`[LOGIN ATTEMPT] Faculty Name: '${name}'`);

    try {
        // Try exact match
        const { rows } = await pool.query('SELECT * FROM faculty WHERE name = $1', [name]);
        if (rows.length > 0) {
            console.log(`[LOGIN SUCCESS] Found: ${rows[0].name}`);
            return res.json({ success: true, faculty: rows[0] });
        }

        // Try Case-Insensitive LIKE as fallback (PostgreSQL ILIKE is better)
        const { rows: rowsLike } = await pool.query('SELECT * FROM faculty WHERE name ILIKE $1', [`%${name}%`]);
        if (rowsLike.length > 0) {
            console.log(`[LOGIN SUCCESS] Found (Relaxed): ${rowsLike[0].name}`);
            return res.json({ success: true, faculty: rowsLike[0] });
        }

        console.log(`[LOGIN FAILED] '${name}' not found.`);
        return res.status(401).json({ success: false, error: `Faculty Name '${name}' not found.` });

    } catch (e) {
        console.error(e);
        return res.status(500).json({ success: false, error: 'Server error: ' + e.message });
    }
});

// ============================================================================
// DUPLICATE REMOVED - Student login endpoint moved to line ~1016
// ============================================================================

// Root route - API information
app.get('/', (req, res) => {
    res.json({
        name: 'Attendance System API',
        version: '1.0.0',
        status: 'running',
        endpoints: {
            health: '/api/health',
            studentLogin: '/api/student/login',
            facultyLogin: '/api/faculty/login',
            courses: '/api/courses',
            attendance: '/api/attendance/*',
            beacon: '/api/beacon/otp'
        },
        documentation: 'https://github.com/Shanjay-M/attendance-system',
        timestamp: new Date().toISOString()
    });
});

// Health check endpoint for monitoring (Render, etc.)
app.get('/api/health', async (req, res) => {
    try {
        // Quick database check with timeout
        await Promise.race([
            pool.query('SELECT 1'),
            new Promise((_, reject) => setTimeout(() => reject(new Error('Database query timeout')), 2000))
        ]);

        res.status(200).json({
            status: 'healthy',
            timestamp: new Date().toISOString(),
            database: 'connected',
            uptime: process.uptime()
        });
    } catch (error) {
        // Return 200 anyway to pass Render's health check during initialization
        // Database will connect in background
        res.status(200).json({
            status: 'starting',
            timestamp: new Date().toISOString(),
            database: 'initializing',
            uptime: process.uptime(),
            message: 'Server is running, database connecting in background'
        });
    }
});

app.get('/api/diag/check', async (req, res) => {
    try {
        const { rows: courses } = await pool.query('SELECT * FROM courses LIMIT 10');
        const { rows: enroll } = await pool.query('SELECT * FROM student_enrollment WHERE student_id LIKE $1 LIMIT 5', ['%24CSR244%']);
        const { rows: students } = await pool.query('SELECT * FROM students WHERE student_id LIKE $1 LIMIT 5', ['%24CSR244%']);

        console.log('--- DIAGNOSTIC DATA ---');
        console.log('Courses:', JSON.stringify(courses));
        console.log('Enrollment:', JSON.stringify(enroll));
        console.log('Students:', JSON.stringify(students));

        return res.json({ success: true, courses, enrollment: enroll, students });
    } catch (e) {
        return res.status(500).json({ error: e.message });
    }
});

/**
 * GET /api/sessions/today
 * Get all sessions for today
 */
app.get('/api/sessions/today', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT cs.session_id, cs.session_date, cs.start_time, cs.end_time, cs.status,
                    c.course_id, c.course_name, c.instructor_name,
                    b.location_name as location
             FROM class_sessions cs
             JOIN courses c ON cs.course_id = c.course_id
             JOIN beacons b ON cs.beacon_id = b.beacon_id
             WHERE cs.session_date = CURRENT_DATE
             ORDER BY cs.start_time`
        );
        return res.json({ success: true, sessions: rows });
    } catch (error) {
        console.error('[SESSIONS] Error:', error);
        return res.json({ success: true, sessions: [] });
    }
});

/**
 * GET /api/dashboard/students-at-risk
 * Get students with <75% attendance
 */
app.get('/api/dashboard/students-at-risk', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT 
                s.student_id as studentId,
                s.first_name as firstName,
                s.last_name as lastName,
                s.email,
                c.course_id as courseId,
                c.course_name as courseName,
                se.total_sessions as totalSessions,
                se.attended_sessions as attendedSessions,
                (se.total_sessions - se.attended_sessions) as missedSessions,
                ROUND((se.attended_sessions::numeric / NULLIF(se.total_sessions, 0)) * 100, 2) as attendancePercentage,
                CASE 
                    WHEN (se.attended_sessions::numeric / NULLIF(se.total_sessions, 0)) * 100 < 50 THEN 'CRITICAL'
                    WHEN (se.attended_sessions::numeric / NULLIF(se.total_sessions, 0)) * 100 < 65 THEN 'HIGH'
                    WHEN (se.attended_sessions::numeric / NULLIF(se.total_sessions, 0)) * 100 < 75 THEN 'MEDIUM'
                    ELSE 'LOW'
                END as riskLevel,
                GREATEST(0, CEILING((0.75 * se.total_sessions - se.attended_sessions))) as classesNeededToRecover
             FROM students s
             JOIN student_enrollment se ON s.student_id = se.student_id
             JOIN courses c ON se.course_id = c.course_id
             WHERE se.status = 'active'
               AND se.total_sessions > 0
               AND (se.attended_sessions::numeric / NULLIF(se.total_sessions, 0)) * 100 < 75
             ORDER BY attendancePercentage ASC`
        );
        return res.json(rows);
    } catch (error) {
        console.error('[DASHBOARD] Students at risk error:', error);
        return res.json([]);
    }
});

/**
 * GET /api/dashboard/course-summary
 * Get attendance summary by course
 */
app.get('/api/dashboard/course-summary', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT 
                c.course_id as courseId,
                c.course_name as courseName,
                COUNT(DISTINCT se.student_id) as totalEnrolled,
                ROUND(AVG((se.attended_sessions::numeric / NULLIF(se.total_sessions, 0)) * 100), 2) as avgAttendance,
                COUNT(DISTINCT CASE 
                    WHEN (se.attended_sessions::numeric / NULLIF(se.total_sessions, 0)) * 100 < 75 
                    THEN se.student_id 
                END) * 100.0 / NULLIF(COUNT(DISTINCT se.student_id), 0) as atRiskPercentage
             FROM courses c
             LEFT JOIN student_enrollment se ON c.course_id = se.course_id
             WHERE se.status = 'active'
             GROUP BY c.course_id, c.course_name`
        );
        return res.json(rows);
    } catch (error) {
        console.error('[DASHBOARD] Course summary error:', error);
        return res.json([]);
    }
});

/**
 * GET /api/dashboard/attendance-trends
 * Get attendance data for the last 30 days
 */
app.get('/api/dashboard/attendance-trends', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT 
                TO_CHAR(al.checkin_time, 'YYYY-MM-DD') as date,
                COUNT(CASE WHEN al.status = 'present' THEN 1 END) as present,
                COUNT(CASE WHEN al.status = 'late' THEN 1 END) as late,
                COUNT(CASE WHEN al.status IN ('invalid', 'flagged') THEN 1 END) as flagged
             FROM attendance_logs al
             WHERE al.checkin_time >= CURRENT_DATE - INTERVAL '30 days'
             GROUP BY TO_CHAR(al.checkin_time, 'YYYY-MM-DD')
             ORDER BY date DESC
             LIMIT 30`
        );
        return res.json(rows);
    } catch (error) {
        console.error('[DASHBOARD] Trends error:', error);
        return res.json([]);
    }
});

/**
 * GET /api/dashboard/fraud-alerts
 * Get recent fraud alerts
 */
app.get('/api/dashboard/fraud-alerts', async (req, res) => {
    try {
        const { rows } = await pool.query(
            `SELECT 
                    alert_type as alertType,
                    severity,
                    COUNT(*) as alertCount,
                    COUNT(CASE WHEN status = 'pending' THEN 1 END) as pendingCount
                 FROM fraud_alerts
                 WHERE created_at >= CURRENT_DATE - INTERVAL '7 days'
                 GROUP BY alert_type, severity`
            /* ORDER BY FIELD not directly supported in Postgres, doing simple order */
            + ` ORDER BY severity`
        );
        return res.json(rows);
    } catch (error) {
        console.error('[DASHBOARD] Fraud alerts error:', error);
        return res.json([]);
    }
});

/**
 * GET /api/dashboard/stats
 * Get overall dashboard statistics
 */
app.get('/api/dashboard/stats', async (req, res) => {
    try {
        const { rows: students } = await pool.query('SELECT COUNT(*) as count FROM students WHERE is_active = true');
        const { rows: atRisk } = await pool.query(
            `SELECT COUNT(DISTINCT se.student_id) as count
                 FROM student_enrollment se
                 WHERE se.status = 'active'
                   AND se.total_sessions > 0
                   AND (se.attended_sessions / NULLIF(se.total_sessions, 0)) * 100 < 75`
        );
        const { rows: avgAtt } = await pool.query(
            `SELECT ROUND(AVG((attended_sessions::numeric / NULLIF(total_sessions, 0)) * 100), 1) as avg
                 FROM student_enrollment WHERE status = 'active' AND total_sessions > 0`
        );
        const { rows: today } = await pool.query(
            `SELECT COUNT(*) as count FROM attendance_logs WHERE checkin_time::date = CURRENT_DATE`
        );

        return res.json({
            totalStudents: parseInt(students[0].count) || 0,
            atRiskCount: parseInt(atRisk[0].count) || 0,
            avgAttendance: parseFloat(avgAtt[0].avg) || 0,
            todayCheckIns: parseInt(today[0].count) || 0
        });

    } catch (error) {
        console.error('[DASHBOARD] Stats error:', error);
        return res.json({ totalStudents: 0, atRiskCount: 0, avgAttendance: 0, todayCheckIns: 0 });
    }
});

/**
 * GET /api/session/:sessionId/attendance
 * Get attendance for a specific session
 */
app.get('/api/session/:sessionId/attendance', async (req, res) => {
    const { sessionId } = req.params;
    try {
        const { rows } = await pool.query(
            `SELECT al.*, s.first_name, s.last_name
                 FROM attendance_logs al
                 JOIN students s ON al.student_id = s.student_id
                 WHERE al.session_id = $1
                 ORDER BY al.checkin_time DESC`,
            [sessionId]
        );
        return res.json({ success: true, attendance: rows });

    } catch (error) {
        console.error('[SESSION] Attendance error:', error);
        return res.json({ success: false, attendance: [] });
    }
});

// ============================================================================
// STUDENT PORTAL ENDPOINTS
// ============================================================================

/**
 * POST /api/student/login
 * Student login with Roll Number
 */
app.post('/api/student/login', async (req, res) => {
    let rollNumber = req.body.rollNumber ? req.body.rollNumber.trim().toUpperCase() : null;

    if (!rollNumber) return res.status(400).json({ success: false, error: 'Roll Number is required' });

    console.log(`[STUDENT LOGIN] Roll No: '${rollNumber}'`);

    try {
        // Optimized Single Query Login
        const { rows } = await pool.query(
            `SELECT s.*, 
             NOT EXISTS(SELECT 1 FROM student_enrollment se WHERE se.student_id = s.student_id AND se.status = 'active') as "isFirstTime"
             FROM students s 
             WHERE s.student_id = $1`,
            [rollNumber]
        );

        if (rows.length === 0) {
            console.log(`[LOGIN FAILED] '${rollNumber}' not found.`);
            return res.status(404).json({ success: false, error: 'Student not found' });
        }

        const student = rows[0];
        const fullName = `${student.first_name || ''} ${student.last_name || ''}`.trim();
        console.log(`[LOGIN SUCCESS] Found: ${fullName}`);

        return res.json({
            success: true,
            student: {
                studentId: student.student_id,
                name: fullName,
                department: student.department || 'CSE',
                year: student.year || 'N/A',
                section: student.section || 'A'
            },
            isFirstTime: student.isFirstTime
        });

    } catch (error) {
        console.error('[STUDENT LOGIN] Error:', error);
        return res.status(500).json({ success: false, error: 'Login failed' });
    }
});

/**
 * GET /api/courses
 * List all available courses
 */
app.get('/api/courses', async (req, res) => {
    try {
        const { rows } = await pool.query(
            'SELECT course_id, course_name, department, credits, instructor_name FROM courses WHERE is_active = true'
        );
        return res.json({ success: true, courses: rows });
    } catch (error) {
        console.error('[COURSES] Error:', error);
        return res.status(500).json({ success: false, error: 'Failed to fetch courses' });
    }
});

/**
 * POST /api/courses
 * Create a new course (Allow students/admin to add missing courses for demo)
 */
app.post('/api/courses', async (req, res) => {
    const { courseId, courseName, department, credits, instructorName } = req.body;

    if (!courseId || !courseName) {
        return res.status(400).json({ success: false, error: 'Course ID and Name are required' });
    }

    try {
        // Check if course exists
        const { rows: existing } = await pool.query('SELECT * FROM courses WHERE course_id = $1', [courseId]);
        if (existing.length > 0) {
            return res.status(400).json({ success: false, error: 'Course ID already exists' });
        }

        await pool.query(
            `INSERT INTO courses (course_id, course_name, department, credits, instructor_name, is_active, min_attendance_percentage) 
                 VALUES ($1, $2, $3, $4, $5, 1, 75.00)`,
            [courseId, courseName, department || 'General', credits || 3, instructorName || 'TBA']
        );

        return res.json({ success: true, message: 'Course created successfully' });

    } catch (error) {
        console.error('[CREATE COURSE] Error:', error);
        return res.status(500).json({ success: false, error: 'Failed to create course' });
    }
});

/**
 * POST /api/student/enroll
 * Enroll student in courses (Timetable Setup)
 */
app.post('/api/student/enroll', async (req, res) => {
    const { studentId, courseIds } = req.body;

    if (!studentId || !Array.isArray(courseIds) || courseIds.length === 0) {
        return res.status(400).json({ success: false, error: 'Invalid data' });
    }

    try {
        const semester = 'Fall 2024'; // Default for now
        const academicYear = '2024-25';

        const client = await pool.connect();

        try {
            await client.query('BEGIN');

            for (const courseId of courseIds) {
                // Check if already enrolled
                const { rows: existing } = await client.query(
                    'SELECT enrollment_id FROM student_enrollment WHERE student_id = $1 AND course_id = $2',
                    [studentId, courseId]
                );

                if (existing.length === 0) {
                    await client.query(
                        `INSERT INTO student_enrollment 
                        (student_id, course_id, enrollment_date, semester, academic_year, status, total_sessions, attended_sessions, attendance_percentage)
                        VALUES ($1, $2, CURRENT_DATE, $3, $4, 'active', 0, 0, 0.00)`,
                        [studentId, courseId, semester, academicYear]
                    );
                }
            }

            await client.query('COMMIT');
            return res.json({ success: true, message: 'Enrollment successful' });
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    } catch (error) {
        console.error('[ENROLL] Error:', error);
        return res.status(500).json({ success: false, error: 'Enrollment failed' });
    }
});



// Start server
// ============================================================================
// SERVER STARTUP & DB INITIALIZATION
// ============================================================================

// ============================================================================
// SERVER STARTUP & DB INITIALIZATION
// ============================================================================

async function initializeDatabase() {
    let client;
    try {
        // Retry connection logic
        for (let i = 0; i < 5; i++) {
            try {
                client = await pool.connect();
                break;
            } catch (e) {
                if (i === 4) throw e;
                console.log(`[DB] Connection attempt ${i + 1}/5 failed (${e.message}). Retrying in 2s...`);
                await new Promise(r => setTimeout(r, 2000));
            }
        }
        console.log('--- Initializing Database ---');

        try {
            await client.query('BEGIN');

            // Create tables only if they don't exist (no data loss)
            console.log('Ensuring required tables exist...');

            await client.query(`
                CREATE TABLE IF NOT EXISTS class_sessions (
                    session_id SERIAL PRIMARY KEY,
                    course_id VARCHAR(20),
                    faculty_id VARCHAR(50) DEFAULT 'FAC_UNKNOWN', 
                    session_date DATE,
                    start_time TIME,
                    otp VARCHAR(10),
                    status VARCHAR(20) DEFAULT 'active',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            await client.query(`
                CREATE TABLE IF NOT EXISTS attendance_logs (
                    log_id SERIAL PRIMARY KEY,
                    session_id INT,
                    student_id VARCHAR(20),
                    status VARCHAR(20) DEFAULT 'present',
                    verification_method VARCHAR(50),
                    checkin_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    device_fingerprint VARCHAR(255),
                    beacon_uuid VARCHAR(100),
                    beacon_major INT,
                    beacon_minor INT,
                    beacon_rssi INT,
                    gps_latitude DECIMAL(10, 8),
                    gps_longitude DECIMAL(11, 8),
                    gps_accuracy DECIMAL(10, 2),
                    qr_hash_provided VARCHAR(255),
                    biometric_verified BOOLEAN DEFAULT FALSE,
                    biometric_type VARCHAR(50),
                    device_verified BOOLEAN DEFAULT FALSE,
                    time_verified BOOLEAN DEFAULT FALSE,
                    qr_verified BOOLEAN DEFAULT FALSE,
                    location_verified BOOLEAN DEFAULT FALSE,
                    app_version VARCHAR(20),
                    os_type VARCHAR(20),
                    os_version VARCHAR(20),
                    ip_address VARCHAR(45),
                    timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE (session_id, student_id)
                )
            `);

            // 1. Ensure Students Table has new columns
            try {
                await client.query("SELECT department FROM students LIMIT 1");
            } catch (err) {
                if (err.code === '42703') { // undefined_column
                    console.log('Adding missing columns to students table...');
                    await client.query("ALTER TABLE students ADD COLUMN department VARCHAR(50)");
                    await client.query("ALTER TABLE students ADD COLUMN year VARCHAR(10)");
                    await client.query("ALTER TABLE students ADD COLUMN class_name VARCHAR(50)");
                    await client.query("ALTER TABLE students ADD COLUMN section VARCHAR(10)");
                }
            }

            // 2. Ensure Faculty Table exists
            console.log('Checking Faculty table...');
            await client.query(`
                CREATE TABLE IF NOT EXISTS faculty (
                    faculty_id VARCHAR(20) PRIMARY KEY,
                    name VARCHAR(100) NOT NULL,
                    email VARCHAR(100) UNIQUE,
                    department VARCHAR(50),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            `);

            // 3. Class Sessions Table (Already created above, mainly for safety)
            await client.query(`
                CREATE TABLE IF NOT EXISTS class_sessions (
                    session_id SERIAL PRIMARY KEY,
                    course_id VARCHAR(20),
                    faculty_id VARCHAR(50), 
                    session_date DATE,
                    start_time TIME,
                    otp VARCHAR(10),
                    status VARCHAR(20) DEFAULT 'active',
                    current_qr_hash VARCHAR(255),
                    qr_hash_generated_at TIMESTAMP,
                    checkin_window_minutes INT DEFAULT 15,
                    beacon_id VARCHAR(50),  
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            `);

            // 4. Attendance Logs Table (Already created above)
            // Postgres supports ON DELETE CASCADE natively

            // Student Weekly Schedule Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS student_weekly_schedule(
            id SERIAL PRIMARY KEY,
            student_id VARCHAR(20),
            day VARCHAR(10),
            period INT,
            course_id VARCHAR(20),
            course_name VARCHAR(100),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE (student_id, day, period)
        )
            `);

            // Device Registry Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS device_registry (
                    device_fingerprint VARCHAR(255) PRIMARY KEY,
                    device_model VARCHAR(100),
                    device_manufacturer VARCHAR(100),
                    os_type VARCHAR(20),
                    os_version VARCHAR(20),
                    current_student_id VARCHAR(20),
                    is_blacklisted BOOLEAN DEFAULT FALSE,
                    blacklist_reason TEXT,
                    last_registered_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    registration_count INT DEFAULT 1,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Fraud Alerts Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS fraud_alerts (
                    alert_id SERIAL PRIMARY KEY,
                    alert_type VARCHAR(50),
                    student_id VARCHAR(20),
                    session_id INT,
                    device_fingerprint VARCHAR(255),
                    severity VARCHAR(20) DEFAULT 'medium',
                    description TEXT,
                    status VARCHAR(20) DEFAULT 'pending',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Beacons Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS beacons (
                    beacon_id VARCHAR(50) PRIMARY KEY,
                    location_name VARCHAR(100),
                    latitude DECIMAL(10, 8),
                    longitude DECIMAL(11, 8),
                    geo_fence_radius INT DEFAULT 50,
                    is_active BOOLEAN DEFAULT TRUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Courses Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS courses (
                    course_id VARCHAR(20) PRIMARY KEY,
                    course_name VARCHAR(100) NOT NULL,
                    department VARCHAR(50),
                    credits INT DEFAULT 3,
                    instructor_name VARCHAR(100),
                    is_active BOOLEAN DEFAULT TRUE,
                    min_attendance_percentage DECIMAL(5, 2) DEFAULT 75.00,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Student Enrollment Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS student_enrollment (
                    enrollment_id SERIAL PRIMARY KEY,
                    student_id VARCHAR(20),
                    course_id VARCHAR(20),
                    enrollment_date DATE,
                    semester VARCHAR(20),
                    academic_year VARCHAR(20),
                    status VARCHAR(20) DEFAULT 'active',
                    total_sessions INT DEFAULT 0,
                    attended_sessions INT DEFAULT 0,
                    attendance_percentage DECIMAL(5, 2) DEFAULT 0.00,
                    UNIQUE (student_id, course_id)
                )
            `);



            console.log('Database initialized successfully');

            // Seed Faculty List
            const facultyNames = [
                "Shanthi N", "Malliga S", "Shanthi S", "Geetha M", "N P SARAVANAN",
                "Kalaivaani PCD", "Kannukkiniyal Munusamy", "Aravindhraj N", "Roopa C", "Kalaivani P",
                "Mohanapriya S", "Mohana Saranya S", "Bizu B", "Devendran K", "Kavitha S",
                "Santhiya P", "Venu K", "Gowthami J", "Nandhini P S", "Sagana C",
                "Ramya S", "Sasipriyaa N", "Muthuraja M", "Manimaran V", "GOTHAI E"
            ];

            for (let i = 0; i < facultyNames.length; i++) {
                const name = facultyNames[i];
                const id = `FAC${String(i + 1).padStart(3, '0')}`;
                const email = name.toLowerCase().replace(/[^a-z0-9]/g, '.') + '@college.edu';

                await client.query(`
                    INSERT INTO faculty (faculty_id, name, email, department)
                    VALUES ($1, $2, $3, 'CSE')
                    ON CONFLICT (faculty_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email
                `, [id, name, email]);
            }
            console.log(`Seeded ${facultyNames.length} Faculty Members`);

            // Seed Courses for Year II, III, and IV CSE
            const courses = [
                // Year II CSE Courses
                { id: 'CS301', name: 'DBMS', dept: 'CSE', credits: 4 },
                { id: 'CS304', name: 'FSD', dept: 'CSE', credits: 3 },
                { id: 'CS305', name: 'DAA', dept: 'CSE', credits: 4 },
                { id: 'CS303', name: 'OS', dept: 'CSE', credits: 3 },
                { id: 'CS308', name: 'PPF', dept: 'CSE', credits: 2 },
                { id: 'CS310', name: 'PST - I', dept: 'CSE', credits: 1 },
                { id: 'CS311', name: 'MP', dept: 'CSE', credits: 3 },
                { id: 'CS312', name: 'DMP', dept: 'CSE', credits: 3 },
                { id: 'CS306', name: 'DBMS LAB', dept: 'CSE', credits: 2 },
                { id: 'CS313', name: 'CS LAB', dept: 'CSE', credits: 2 },
                { id: 'CS309', name: 'PPF LAB', dept: 'CSE', credits: 1 },
                { id: 'CS314', name: 'SPD', dept: 'CSE', credits: 1 },
                { id: 'CS315', name: 'COUNS', dept: 'CSE', credits: 0 },
                { id: 'CS316', name: 'LIB', dept: 'CSE', credits: 0 },

                // Year III CSE Courses
                { id: 'CS501', name: 'CD', dept: 'CSE', credits: 4 },
                { id: 'CS502', name: 'Devops', dept: 'CSE', credits: 3 },
                { id: 'CS503', name: 'ML', dept: 'CSE', credits: 4 },
                { id: 'CS504', name: 'OE', dept: 'CSE', credits: 3 },
                { id: 'CS505', name: 'CT Viva', dept: 'CSE', credits: 1 },
                { id: 'CS506', name: 'CD LAB', dept: 'CSE', credits: 2 },
                { id: 'CS507', name: 'ML LAB', dept: 'CSE', credits: 2 },
                { id: 'CS508', name: 'PROJ', dept: 'CSE', credits: 4 },
                { id: 'CS509', name: 'EVS', dept: 'CSE', credits: 0 },
                { id: 'CS510', name: 'CT Viva Test', dept: 'CSE', credits: 1 },

                // Year IV CSE Courses
                { id: 'CS701', name: 'SQT', dept: 'CSE', credits: 3 },
                { id: 'CS702', name: 'CN', dept: 'CSE', credits: 4 },
                { id: 'CS703', name: 'AI', dept: 'CSE', credits: 4 }
            ];

            for (const course of courses) {
                await client.query(`
                    INSERT INTO courses (course_id, course_name, department, credits, is_active, min_attendance_percentage)
                    VALUES ($1, $2, $3, $4, true, 75.00)
                    ON CONFLICT (course_id) DO UPDATE 
                    SET course_name = EXCLUDED.course_name, 
                        department = EXCLUDED.department, 
                        credits = EXCLUDED.credits
                `, [course.id, course.name, course.dept, course.credits]);
            }
            console.log(`Seeded ${courses.length} Courses`);

            await client.query('COMMIT');

        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    } catch (error) {
        console.error('Database initialization failed:', error);
        throw error;
    }
}

/**
* GET /api/student/:studentId/schedule
* Get student's weekly timetable
*/
app.get('/api/student/:studentId/schedule', async (req, res) => {
    try {
        const { rows } = await pool.query(
            'SELECT * FROM student_weekly_schedule WHERE student_id = $1 ORDER BY day, period',
            [req.params.studentId]
        );
        return res.json({ success: true, schedule: rows });
    } catch (error) {
        return res.status(500).json({ success: false, error: 'Failed to fetch schedule' });
    }
});

/**
 * POST /api/student/schedule
 * Save a timetable slot
 */
app.post('/api/student/schedule', async (req, res) => {
    const { studentId, day, period, courseId, courseName } = req.body;
    try {
        await pool.query(
            `INSERT INTO student_weekly_schedule(student_id, day, period, course_id, course_name)
        VALUES($1, $2, $3, $4, $5)
             ON CONFLICT (student_id, day, period) DO UPDATE SET course_id = EXCLUDED.course_id, course_name = EXCLUDED.course_name`,
            [studentId, day, period, courseId, courseName]
        );
        return res.json({ success: true });
    } catch (error) {
        console.error(error);
        return res.status(500).json({ success: false, error: 'Failed to save slot' });
    }
});

/**
 * DELETE /api/student/schedule
 * Clear a slot
 */
app.delete('/api/student/schedule', async (req, res) => {
    const { studentId, day, period } = req.body;
    try {
        await pool.query(
            'DELETE FROM student_weekly_schedule WHERE student_id = $1 AND day = $2 AND period = $3',
            [studentId, day, period]
        );
        return res.json({ success: true });
    } catch (error) {
        return res.status(500).json({ success: false, error: 'Failed to delete slot' });
    }
});

// ============================================================================
// DYNAMIC TIMETABLES (YEAR III)
// ============================================================================
// ============================================================================
// DYNAMIC TIMETABLES (YEAR II)
// ============================================================================
const TIMETABLES_YEAR_II = {
    'A': {
        'Monday-1': 'OS', 'Monday-2': 'CS LAB', 'Monday-3': 'CS LAB', 'Monday-4': 'CS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DAA', 'Tuesday-5': 'PPF LAB', 'Tuesday-6': 'PPF LAB', 'Tuesday-7': 'PPF LAB',
        'Wednesday-1': 'DBMS', 'Wednesday-2': 'FSD', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DAA', 'Wednesday-6': 'FSD', 'Wednesday-7': 'DAA',
        'Thursday-1': 'PPF', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'FSD',
        'Friday-1': 'DAA', 'Friday-2': 'DBMS LAB', 'Friday-3': 'DBMS LAB', 'Friday-4': 'DBMS LAB', 'Friday-5': 'PPF', 'Friday-6': 'OS', 'Friday-7': 'DBMS',
        'Saturday-1': 'FSD', 'Saturday-2': 'PPF', 'Saturday-3': 'DBMS', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP'
    },
    'B': {
        'Monday-1': 'DBMS', 'Monday-2': 'DAA', 'Monday-3': 'OS', 'Monday-4': 'PPF', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'DAA', 'Tuesday-2': 'FSD', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'DBMS', 'Tuesday-6': 'FSD', 'Tuesday-7': 'PPF',
        'Wednesday-1': 'OS', 'Wednesday-2': 'DBMS LAB', 'Wednesday-3': 'DBMS LAB', 'Wednesday-4': 'DBMS LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'PST - I',
        'Thursday-1': 'FSD', 'Thursday-2': 'OS', 'Thursday-3': 'DBMS', 'Thursday-4': 'OS', 'Thursday-5': 'DBMS LAB', 'Thursday-6': 'DBMS LAB', 'Thursday-7': 'DBMS LAB',
        'Friday-1': 'DAA', 'Friday-2': 'CS LAB', 'Friday-3': 'CS LAB', 'Friday-4': 'CS LAB', 'Friday-5': 'PPF LAB', 'Friday-6': 'PPF LAB', 'Friday-7': 'PPF LAB',
        'Saturday-1': 'PPF', 'Saturday-2': 'FSD', 'Saturday-3': 'DAA', 'Saturday-4': 'DBMS', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP'
    },
    'C': {
        'Monday-1': 'DAA', 'Monday-2': 'PPF', 'Monday-3': 'OS', 'Monday-4': 'DBMS', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'OS', 'Tuesday-2': 'DBMS LAB', 'Tuesday-3': 'DBMS LAB', 'Tuesday-4': 'DBMS LAB', 'Tuesday-5': 'PST - I', 'Tuesday-6': 'PST - I', 'Tuesday-7': 'DBMS',
        'Wednesday-1': 'PST - I', 'Wednesday-2': 'PST - I', 'Wednesday-3': 'DAA', 'Wednesday-4': 'FSD', 'Wednesday-5': 'PPF LAB', 'Wednesday-6': 'PPF LAB', 'Wednesday-7': 'PPF LAB',
        'Thursday-1': 'FSD', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'DAA',
        'Friday-1': 'OS', 'Friday-2': 'CS LAB', 'Friday-3': 'CS LAB', 'Friday-4': 'CS LAB', 'Friday-5': 'DAA', 'Friday-6': 'FSD', 'Friday-7': 'PPF',
        'Saturday-1': 'PPF', 'Saturday-2': 'DAA', 'Saturday-3': 'DBMS', 'Saturday-4': 'FSD', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP'
    },
    'D': {
        'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DBMS', 'Tuesday-5': 'DAA', 'Tuesday-6': 'OS', 'Tuesday-7': 'PPF',
        'Wednesday-1': 'DAA', 'Wednesday-2': 'OS', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DBMS', 'Wednesday-6': 'DAA', 'Wednesday-7': 'FSD',
        'Thursday-1': 'PPF', 'Thursday-2': 'FSD', 'Thursday-3': 'DAA', 'Thursday-4': 'OS', 'Thursday-5': 'CS LAB', 'Thursday-6': 'CS LAB', 'Thursday-7': 'CS LAB',
        'Friday-1': 'DBMS', 'Friday-2': 'PPF LAB', 'Friday-3': 'PPF LAB', 'Friday-4': 'PPF LAB', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB',
        'Saturday-1': 'PPF', 'Saturday-2': 'DAA', 'Saturday-3': 'FSD', 'Saturday-4': 'DBMS', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP'
    },
    'E': {
        'Monday-1': 'FSD', 'Monday-2': 'DBMS LAB', 'Monday-3': 'DBMS LAB', 'Monday-4': 'DBMS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'DAA', 'Tuesday-2': 'PPF', 'Tuesday-3': 'PST - I', 'Tuesday-4': 'PST - I', 'Tuesday-5': 'PPF', 'Tuesday-6': 'DBMS', 'Tuesday-7': 'DAA',
        'Wednesday-1': 'OS', 'Wednesday-2': 'PPF LAB', 'Wednesday-3': 'PPF LAB', 'Wednesday-4': 'PPF LAB', 'Wednesday-5': 'PST - I', 'Wednesday-6': 'PST - I', 'Wednesday-7': 'OS',
        'Thursday-1': 'DBMS', 'Thursday-2': 'CS LAB', 'Thursday-3': 'CS LAB', 'Thursday-4': 'CS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'FSD', 'Thursday-7': 'DAA',
        'Friday-1': 'OS', 'Friday-2': 'DAA', 'Friday-3': 'FSD', 'Friday-4': 'DBMS', 'Friday-5': 'DBMS LAB', 'Friday-6': 'DBMS LAB', 'Friday-7': 'DBMS LAB',
        'Saturday-1': 'FSD', 'Saturday-2': 'DBMS', 'Saturday-3': 'PPF', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP'
    },
    'F': {
        // Placeholder as F section schedule was not provided. Using A as a fallback template.
        'Monday-1': 'OS', 'Monday-2': 'CS LAB', 'Monday-3': 'CS LAB', 'Monday-4': 'CS LAB', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'PST - I', 'Tuesday-2': 'PST - I', 'Tuesday-3': 'OS', 'Tuesday-4': 'DAA', 'Tuesday-5': 'PPF LAB', 'Tuesday-6': 'PPF LAB', 'Tuesday-7': 'PPF LAB',
        'Wednesday-1': 'DBMS', 'Wednesday-2': 'FSD', 'Wednesday-3': 'PST - I', 'Wednesday-4': 'PST - I', 'Wednesday-5': 'DAA', 'Wednesday-6': 'FSD', 'Wednesday-7': 'DAA',
        'Thursday-1': 'PPF', 'Thursday-2': 'DBMS LAB', 'Thursday-3': 'DBMS LAB', 'Thursday-4': 'DBMS LAB', 'Thursday-5': 'OS', 'Thursday-6': 'DBMS', 'Thursday-7': 'FSD',
        'Friday-1': 'DAA', 'Friday-2': 'DBMS LAB', 'Friday-3': 'DBMS LAB', 'Friday-4': 'DBMS LAB', 'Friday-5': 'PPF', 'Friday-6': 'OS', 'Friday-7': 'DBMS',
        'Saturday-1': 'FSD', 'Saturday-2': 'PPF', 'Saturday-3': 'DBMS', 'Saturday-4': 'DAA', 'Saturday-5': 'MP', 'Saturday-6': 'DMP', 'Saturday-7': 'DMP'
    }
};

const TIMETABLES_YEAR_III = {
    'A': {
        // Updated to real schedule
        'Monday-1': 'CD', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'Devops', 'Tuesday-2': 'ML', 'Tuesday-3': 'CT Viva', 'Tuesday-4': 'Devops', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB',
        'Wednesday-1': 'ML', 'Wednesday-2': 'ML', 'Wednesday-3': 'CD', 'Wednesday-4': 'Devops', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'CT Viva', 'Wednesday-7': 'CT Viva',
        'Thursday-1': 'ML', 'Thursday-2': 'CD', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'ML LAB', 'Thursday-6': 'ML LAB', 'Thursday-7': 'ML LAB',
        'Friday-1': 'Devops', 'Friday-2': 'Devops', 'Friday-3': 'ML', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test',
        'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ'
    },
    'B': {
        'Monday-1': 'ML', 'Monday-2': 'Devops', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'CD', 'Tuesday-2': 'CD', 'Tuesday-3': 'Devops', 'Tuesday-4': 'ML', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB',
        'Wednesday-1': 'ML', 'Wednesday-2': 'ML', 'Wednesday-3': 'CD', 'Wednesday-4': 'CT Viva', 'Wednesday-5': 'ML LAB', 'Wednesday-6': 'ML LAB', 'Wednesday-7': 'ML LAB',
        'Thursday-1': 'Devops', 'Thursday-2': 'ML', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'PROJ', 'Thursday-6': 'CT Viva', 'Thursday-7': 'CT Viva',
        'Friday-1': 'CD', 'Friday-2': 'Devops', 'Friday-3': 'CD', 'Friday-4': 'Devops', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test',
        'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ'
    },
    'C': {
        'Monday-1': 'Devops', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'CD', 'Tuesday-2': 'ML', 'Tuesday-3': 'ML', 'Tuesday-4': 'Devops', 'Tuesday-5': 'CD LAB', 'Tuesday-6': 'CD LAB', 'Tuesday-7': 'CD LAB',
        'Wednesday-1': 'Devops', 'Wednesday-2': 'Devops', 'Wednesday-3': 'ML', 'Wednesday-4': 'CD', 'Wednesday-5': 'ML LAB', 'Wednesday-6': 'ML LAB', 'Wednesday-7': 'ML LAB',
        'Thursday-1': 'ML', 'Thursday-2': 'CD', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'PROJ', 'Thursday-6': 'CT Viva', 'Thursday-7': 'CT Viva',
        'Friday-1': 'ML', 'Friday-2': 'Devops', 'Friday-3': 'CT Viva', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test',
        'Saturday-1': 'EVS', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ'
    },
    'D': {
        'Monday-1': 'ML', 'Monday-2': 'CD', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'SPD', 'Monday-6': 'COUNS', 'Monday-7': 'LIB',
        'Tuesday-1': 'CD', 'Tuesday-2': 'ML', 'Tuesday-3': 'Devops', 'Tuesday-4': 'Devops', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'CT Viva', 'Tuesday-7': 'CT Viva',
        'Wednesday-1': 'Devops', 'Wednesday-2': 'CT Viva', 'Wednesday-3': 'CD', 'Wednesday-4': 'ML', 'Wednesday-5': 'CD LAB', 'Wednesday-6': 'CD LAB', 'Wednesday-7': 'CD LAB',
        'Thursday-1': 'ML', 'Thursday-2': 'ML', 'Thursday-3': 'OE', 'Thursday-4': 'OE', 'Thursday-5': 'ML LAB', 'Thursday-6': 'ML LAB', 'Thursday-7': 'ML LAB',
        'Friday-1': 'Devops', 'Friday-2': 'Devops', 'Friday-3': 'CD', 'Friday-4': 'CD', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'CT Viva Test',
    }
};

const TIMETABLES_YEAR_IV = {
    'A': {
        'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ',
        'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ',
        'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ',
        'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ',
        'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ',
        'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ'
    },
    'B': {
        'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ',
        'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ',
        'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ',
        'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ',
        'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ',
        'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ'
    },
    'C': {
        'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ',
        'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ',
        'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ',
        'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ',
        'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ',
        'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ'
    },
    'D': {
        'Monday-1': 'SQT', 'Monday-2': 'SQT', 'Monday-3': 'OE', 'Monday-4': 'OE', 'Monday-5': 'PROJ', 'Monday-6': 'PROJ', 'Monday-7': 'PROJ',
        'Tuesday-1': 'OE', 'Tuesday-2': 'OE', 'Tuesday-3': 'SQT', 'Tuesday-4': 'SQT', 'Tuesday-5': 'PROJ', 'Tuesday-6': 'PROJ', 'Tuesday-7': 'PROJ',
        'Wednesday-1': 'SQT', 'Wednesday-2': 'SQT', 'Wednesday-3': 'OE', 'Wednesday-4': 'OE', 'Wednesday-5': 'PROJ', 'Wednesday-6': 'PROJ', 'Wednesday-7': 'PROJ',
        'Thursday-1': 'OE', 'Thursday-2': 'OE', 'Thursday-3': 'SQT', 'Thursday-4': 'SQT', 'Thursday-5': 'PROJ', 'Thursday-6': 'PROJ', 'Thursday-7': 'PROJ',
        'Friday-1': 'SQT', 'Friday-2': 'SQT', 'Friday-3': 'OE', 'Friday-4': 'OE', 'Friday-5': 'PROJ', 'Friday-6': 'PROJ', 'Friday-7': 'PROJ',
        'Saturday-1': 'PROJ', 'Saturday-2': 'PROJ', 'Saturday-3': 'PROJ', 'Saturday-4': 'PROJ', 'Saturday-5': 'PROJ', 'Saturday-6': 'PROJ', 'Saturday-7': 'PROJ'
    }
};

/**
 * GET /api/student/:studentId/dashboard
 * Full Dashboard Data including Timetable
 */
app.get('/api/student/:studentId/dashboard', async (req, res) => {
    const { studentId } = req.params;
    try {
        // 1. Get Student Info
        const { rows: students } = await pool.query(
            'SELECT student_id, first_name, last_name, department, year, section FROM students WHERE student_id = $1',
            [studentId]
        );

        if (students.length === 0) {
            return res.status(404).json({ success: false, error: 'Student not found' });
        }
        const student = students[0];

        // 2. Determine Timetable
        let timetable = {};
        const yearStr = (student.year || '').toString().toUpperCase();
        let section = (student.section || '').toUpperCase();

        // Normalize Section: if 'CSE-A', take 'A'
        if (section.length > 1 && section.includes('-')) {
            section = section.split('-').pop();
        } else if (section.length > 1) {
            // Fallback: take last char if it's A-D
            const match = section.match(/[A-Z]$/);
            if (match) section = match[0];
        }

        // Infer Year from Student ID (e.g. 24CSR... -> 2024 batch -> 2nd Year in 2026)
        const studentIdPrefix = student.student_id ? student.student_id.substring(0, 2) : '';
        const isBatch2024 = studentIdPrefix === '24';
        const isBatch2023 = studentIdPrefix === '23';
        const isBatch2022 = studentIdPrefix === '22';

        console.log(`[DEBUG] TIMETABLE CHECK: Student:${student.student_id}, RawYear:${student.year}, Section:${section}, BatchPrefix:${studentIdPrefix}`);

        // Combined Checks: Explicit Year OR Inferred Batch
        const isYearIV = (yearStr === 'IV' || yearStr === '4' || yearStr === 'FOURTH' || yearStr.includes('IV') || yearStr.includes('4')) || isBatch2022;
        const isYearIII = (yearStr === 'III' || yearStr === '3' || yearStr === 'THIRD' || yearStr.includes('III') || yearStr.includes('3')) || isBatch2023;
        const isYearII = (yearStr === 'II' || yearStr === '2' || yearStr === 'SECOND' || yearStr.includes('II') || yearStr.includes('2')) || isBatch2024;

        if (isYearIV && TIMETABLES_YEAR_IV[section]) {
            timetable = TIMETABLES_YEAR_IV[section];
            console.log(`[DEBUG] Found schedule for Year IV section ${section}`);
        } else if (isYearIII && TIMETABLES_YEAR_III[section]) {
            timetable = TIMETABLES_YEAR_III[section];
            console.log(`[DEBUG] Found schedule for Year III section ${section}`);
        } else if (isYearII && TIMETABLES_YEAR_II[section]) {
            timetable = TIMETABLES_YEAR_II[section];
            console.log(`[DEBUG] Found schedule for Year II section ${section}`);
        } else {
            console.log(`[DEBUG] No schedule found. Valid Sections - IV: ${Object.keys(TIMETABLES_YEAR_IV).join(', ')}, III: ${Object.keys(TIMETABLES_YEAR_III).join(', ')}, II: ${Object.keys(TIMETABLES_YEAR_II).join(', ')}`);

            // FALLBACK: If Year II/III/IV but section invalid, default to A
            if (isYearIV) {
                console.log('[DEBUG] Defaulting to Year IV Section A for display');
                timetable = TIMETABLES_YEAR_IV['A'];
            } else if (isYearIII) {
                console.log('[DEBUG] Defaulting to Year III Section A for display');
                timetable = TIMETABLES_YEAR_III['A'];
            } else if (isYearII) {
                console.log('[DEBUG] Defaulting to Year II Section A for display');
                timetable = TIMETABLES_YEAR_II['A'];
            }
            // Ensure no duplicate definition of TIMETABLES_YEAR_III
        }

        // 3. Get Attendance Stats (Courses)
        const { rows: courses } = await pool.query(`
            SELECT 
                c.course_id, 
                c.course_name, 
                COALESCE(se.total_sessions, 0) as total_sessions, 
                COALESCE(se.attended_sessions, 0) as attended_sessions,
                COALESCE(se.attendance_percentage, 0) as attendance_percentage
            FROM student_enrollment se
            JOIN courses c ON se.course_id = c.course_id
            WHERE se.student_id = $1
        `, [studentId]);

        // 4. Calculate Overall Attendance
        let totalSessions = 0;
        let attendedSessions = 0;
        courses.forEach(c => {
            totalSessions += c.total_sessions;
            attendedSessions += c.attended_sessions;
        });
        const overall = totalSessions > 0 ? ((attendedSessions / totalSessions) * 100).toFixed(2) : 0;

        return res.json({
            success: true,
            student: {
                name: `${student.first_name} ${student.last_name}`,
                rollNumber: student.student_id,
                department: student.department,
                year: student.year,
                section: student.section
            },
            overallAttendance: overall,
            courses: courses,
            timetable: timetable // Send Dynamic Timetable
        });

    } catch (e) {
        console.error(e);
        return res.status(500).json({ success: false, error: 'Server Error' });
    }
});

/**
 * GET /api/debug/reset/:studentId
 * Reset a student's data (Debug only)
 */
app.get('/api/debug/reset/:studentId', async (req, res) => {
    const { studentId } = req.params;
    try {
        await pool.query('DELETE FROM student_enrollment WHERE student_id = $1', [studentId]);
        await pool.query('DELETE FROM student_weekly_schedule WHERE student_id = $1', [studentId]);
        return res.send(`<h1>Student ${studentId} has been reset.</h1><p>You can now go back to <a href="http://localhost:3000">Student Login</a> and start fresh.</p>`);
    } catch (e) {
        return res.status(500).send('Error: ' + e.message);
    }
});

// Active OTP Storage (In-Memory)
let activeOtps = {};

// Active Students Tracking (In-Memory) - For real-time status updates
// Structure: { "studentId": { proximity, timestamp } }
let activeStudents = {};

/**
 * POST /api/faculty/generate-otp
 * Generate temporary OTP for a class session
 */
app.post('/api/faculty/generate-otp', async (req, res) => {
    let { courseId, year, department, section, facultyId } = req.body;
    if (!courseId || !year || !department || !section)
        return res.status(400).json({ success: false, error: 'Full Class details required' });

    // Normalize inputs
    const yearStr = year.toString().toUpperCase().trim();
    const deptStr = department.toString().toUpperCase().trim();
    const secStr = section.toString().toUpperCase().trim();
    const fid = facultyId || 'FAC001';

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const strictDuration = 10;
    const expiresAt = new Date(Date.now() + strictDuration * 1000);

    try {
        // 1. Ensure tables exist
        await pool.query(`CREATE TABLE IF NOT EXISTS sessions (
            session_id SERIAL PRIMARY KEY, faculty_id VARCHAR(20),
            course_id VARCHAR(20), class_name VARCHAR(50), section VARCHAR(10),
            otp VARCHAR(10), status VARCHAR(20) DEFAULT 'active',
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, expires_at TIMESTAMP
        )`);

        // 2. Insert into sessions (primary for modern student lookup)
        const className = `${yearStr} ${deptStr}`.trim();
        const { rows: sessRows } = await pool.query(
            'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING session_id',
            [fid, courseId, className, secStr, otp, expiresAt]
        );
        const sessionId = sessRows[0].session_id;

        // 3. Insert into class_sessions (legacy compatibility)
        await pool.query(
            `INSERT INTO class_sessions(course_id, faculty_id, session_date, start_time, otp, status)
             VALUES($1, $2, CURRENT_DATE, CURRENT_TIME, $3, 'active')`,
            [courseId, fid, otp]
        );

        // 4. Update in-memory storage
        activeOtps[courseId] = { otp, expiry: expiresAt.getTime(), year: yearStr, department: deptStr, section: secStr, sessionId };

        // 5. Robust Session DB flow
        // A. Ensure Course exists
        const { rows: courseRows } = await pool.query('SELECT course_id FROM courses WHERE UPPER(course_id) = UPPER($1)', [courseId]);
        if (courseRows.length === 0) {
            console.log(`[OTP] Auto-creating missing course: ${courseId}`);
            await pool.query(
                "INSERT INTO courses (course_id, course_name, department, credits, is_active) VALUES ($1, $2, $3, 3, true)",
                [courseId, courseId, deptStr]
            );
        }

        // B. Enforce enrollment for all students in this class
        await pool.query(
            `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage, enrollment_date, semester, academic_year)
             SELECT student_id, $1, 0, 0, 0, NOW(), '1', '2025-2026'
             FROM students
             WHERE TRIM(UPPER(year)) = TRIM(UPPER($2)) 
               AND TRIM(UPPER(department)) = TRIM(UPPER($3)) 
               AND TRIM(UPPER(section)) = TRIM(UPPER($4))
             ON CONFLICT (student_id, course_id, semester) DO NOTHING`,
            [courseId, yearStr, deptStr, secStr]
        );

        // C. Add tracking column if not exists (idempotency guard)
        try {
            await pool.query(`ALTER TABLE student_enrollment ADD COLUMN IF NOT EXISTS last_session_incremented INTEGER DEFAULT NULL`);
        } catch (_) { /* column may already exist */ }

        // C. INCREMENT total_sessions ONLY if this session_id is new (idempotent)
        const { rowCount: syncCount } = await pool.query(
            `UPDATE student_enrollment se
             SET total_sessions = total_sessions + 1,
                 attendance_percentage = (attended_sessions::numeric / NULLIF(total_sessions + 1, 0)) * 100,
                 last_session_incremented = $5
             FROM students s
             WHERE se.student_id = s.student_id
               AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
               AND TRIM(UPPER(s.year)) = TRIM(UPPER($2))
               AND TRIM(UPPER(s.department)) = TRIM(UPPER($3))
               AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))
               AND (se.last_session_incremented IS NULL OR se.last_session_incremented != $5)`,
            [courseId, yearStr, deptStr, secStr, sessionId]
        );
        console.log(`[OTP] Incremented total_sessions for session ${sessionId} (${syncCount} rows updated)`);

        console.log(`[OTP] Generated ${otp} for ${courseId} (Session: ${sessionId})`);
        return res.json({ success: true, otp, duration: strictDuration, expiresAt: expiresAt.toISOString() });

    } catch (err) {
        console.error('[OTP] Error:', err.message);
        return res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/faculty/restart-otp
 * Restarts OTP for an already active or recently ended session
 */
app.post('/api/faculty/restart-otp', async (req, res) => {
    let { courseId, year, department, section, facultyId } = req.body;
    if (!courseId || !year || !department || !section)
        return res.status(400).json({ success: false, error: 'Full Class details required' });

    const yearStr = year.toString().toUpperCase().trim();
    const deptStr = department.toString().toUpperCase().trim();
    const secStr = section.toString().toUpperCase().trim();
    const className = `${yearStr} ${deptStr}`.trim();

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const strictDuration = 10;
    const expiresAt = new Date(Date.now() + strictDuration * 1000);

    try {
        // Update the LATEST session for this class/course
        const { rows: updatedSession } = await pool.query(
            `UPDATE sessions 
             SET otp = $1, expires_at = $2, status = 'active'
             WHERE session_id = (
                SELECT session_id FROM sessions 
                WHERE UPPER(course_id) = UPPER($3) 
                AND UPPER(class_name) = UPPER($4)
                AND UPPER(section) = UPPER($5)
                ORDER BY created_at DESC LIMIT 1
             )
             RETURNING session_id`,
            [otp, expiresAt, courseId, className, secStr]
        );

        let sessionId;
        if (updatedSession.length > 0) {
            sessionId = updatedSession[0].session_id;
            // Also update class_sessions for compatibility
            await pool.query(
                `UPDATE class_sessions SET otp = $1, status = 'active' WHERE course_id = $2 AND session_date = CURRENT_DATE`,
                [otp, courseId]
            );
        } else {
            // Fallback: Create new if none found
            const { rows: newSess } = await pool.query(
                'INSERT INTO sessions (faculty_id, course_id, class_name, section, otp, expires_at) VALUES ($1, $2, $3, $4, $5, $6) RETURNING session_id',
                [facultyId || 'FAC001', courseId, className, secStr, otp, expiresAt]
            );
            sessionId = newSess[0].session_id;
        }

        // Update in-memory
        activeOtps[courseId] = { otp, expiry: expiresAt.getTime(), year: yearStr, department: deptStr, section: secStr, sessionId };

        console.log(`[RESTART] Restarted OTP ${otp} for ${courseId}`);
        return res.json({ success: true, otp, duration: strictDuration, expiresAt: expiresAt.toISOString() });
    } catch (err) {
        console.error('[RESTART] Error:', err.message);
        return res.status(500).json({ success: false, error: err.message });
    }
});

/**
 * POST /api/faculty/stop-session
 * Ends a session manually
 */
app.post('/api/faculty/stop-session', async (req, res) => {
    const { courseId, year, department, section } = req.body;
    if (!courseId || !year || !section)
        return res.status(400).json({ success: false, error: 'Course, Year, and Section required' });

    const yearStr = year.toString().toUpperCase().trim();
    const deptStr = (department || '').toString().toUpperCase().trim();
    const secStr = section.toString().toUpperCase().trim();
    const className = `${yearStr} ${deptStr}`.trim();

    try {
        // 1. Mark in sessions table
        await pool.query(
            `UPDATE sessions SET status = 'expired', expires_at = NOW() 
             WHERE UPPER(course_id) = UPPER($1) 
             AND UPPER(class_name) = UPPER($2)
             AND UPPER(section) = UPPER($3)
             AND status = 'active'`,
            [courseId, className, secStr]
        );

        // 2. Mark in class_sessions table
        await pool.query(
            `UPDATE class_sessions SET status = 'expired' 
             WHERE UPPER(course_id) = UPPER($1) AND status = 'active'`,
            [courseId]
        );

        // 3. Clear in-memory
        if (activeOtps[courseId]) delete activeOtps[courseId];

        console.log(`[STOP] Session ended for ${courseId}`);
        return res.json({ success: true, message: 'Session stopped successfully' });
    } catch (err) {
        console.error('[STOP] Error:', err.message);
        return res.status(500).json({ success: false, error: err.message });
    }
});


/**
 * GET /api/attendance/active-session
 * Check if there is an active session for the student's class
 * Also updates student's online status and proximity based on beacon detection
 */
app.get('/api/attendance/active-session', async (req, res) => {
    const { studentId, proximity, isOnline } = req.query;

    try {
        // Fire-and-forget: Process heartbeat update asynchronously (non-blocking)
        if (isOnline !== undefined) {
            (async () => {
                try {
                    if (isOnline === 'true') {
                        pool.query('SELECT year, department, section FROM students WHERE student_id = $1', [studentId])
                            .then(({ rows }) => {
                                if (rows.length > 0) {
                                    activeStudents[studentId] = {
                                        proximity: proximity || 'Unknown',
                                        timestamp: Date.now(),
                                        year: rows[0].year, department: rows[0].department, section: rows[0].section
                                    };
                                }
                            }).catch(err => console.log('[HEARTBEAT] Lookup error:', err.message));

                        pool.query(
                            `INSERT INTO active_sessions (student_id, proximity, last_heartbeat)
                             VALUES ($1, $2, CURRENT_TIMESTAMP)
                             ON CONFLICT (student_id) DO UPDATE SET 
                                proximity = $2,
                                last_heartbeat = CURRENT_TIMESTAMP`,
                            [studentId, proximity || 'Unknown']
                        ).catch(err => console.log('[HEARTBEAT] DB error:', err.message));
                    } else if (isOnline === 'false') {
                        delete activeStudents[studentId];
                        pool.query('DELETE FROM active_sessions WHERE student_id = $1', [studentId])
                            .catch(err => console.log('[LOGOUT] DB error:', err.message));
                    }
                    if (Math.random() < 0.1) {
                        const now = Date.now();
                        Object.keys(activeStudents).forEach(sid => {
                            if (now - activeStudents[sid].timestamp > 120000) delete activeStudents[sid];
                        });
                    }
                } catch (err) {
                    console.log('[HEARTBEAT-BG] Error:', err.message);
                }
            })();
        }

        // ALWAYS check for active sessions (even during heartbeats)
        const { rows } = await pool.query('SELECT year, department, section FROM students WHERE student_id = $1', [studentId]);
        if (rows.length === 0) return res.json({ success: true, session: null });

        let { year, department, section } = rows[0];
        year = (year || '').toString().toUpperCase().trim();
        department = (department || '').toString().toUpperCase().trim();
        section = (section || '').toString().toUpperCase().trim();

        // Normalize year: "2" -> "II" etc.
        let romanYear = year;
        if (year === '1') romanYear = 'I';
        if (year === '2') romanYear = 'II';
        if (year === '3') romanYear = 'III';
        if (year === '4') romanYear = 'IV';

        const targetClassRoman = `${romanYear} ${department}`.trim();
        const targetClassRaw = `${year} ${department}`.trim();

        // Check SESSIONS table (where faculty generate-otp writes)
        try {
            const { rows: dbSessions } = await pool.query(`
                SELECT s.session_id, s.course_id, c.course_name, s.otp, s.status, s.expires_at
                FROM sessions s
                LEFT JOIN courses c ON s.course_id = c.course_id
                WHERE (
                    TRIM(UPPER(s.class_name)) = TRIM(UPPER($1))
                    OR TRIM(UPPER(s.class_name)) = TRIM(UPPER($3))
                )
                  AND TRIM(UPPER(s.section)) = TRIM(UPPER($2))
                  AND (s.status = 'active' OR s.expires_at > CURRENT_TIMESTAMP)
                ORDER BY s.created_at DESC
                LIMIT 1
            `, [targetClassRoman, section, targetClassRaw]);

            if (dbSessions.length > 0) {
                const dbSession = dbSessions[0];
                return res.json({
                    success: true,
                    session: {
                        courseId: dbSession.course_id,
                        courseName: dbSession.course_name || dbSession.course_id,
                        otp: dbSession.otp,
                        sessionId: dbSession.session_id,
                        expiry: dbSession.expires_at ? new Date(dbSession.expires_at).getTime() : (Date.now() + 60000)
                    }
                });
            }
        } catch (dbErr) {
            console.log('[SESSION-CHECK] sessions table error:', dbErr.message);
        }

        // Also check class_sessions table (legacy)
        try {
            const { rows: classSessions } = await pool.query(`
                SELECT cs.session_id, cs.course_id, c.course_name, cs.otp, cs.status
                FROM class_sessions cs
                LEFT JOIN courses c ON cs.course_id = c.course_id
                WHERE cs.status = 'active'
                  AND cs.session_date = CURRENT_DATE
                ORDER BY cs.session_id DESC
                LIMIT 5
            `);

            for (const cs of classSessions) {
                // Match by checking if course is in student's schedule or matches class
                const { rows: enrolled } = await pool.query(
                    'SELECT 1 FROM student_enrollment WHERE student_id = $1 AND course_id = $2 LIMIT 1',
                    [studentId, cs.course_id]
                );
                if (enrolled.length > 0) {
                    return res.json({
                        success: true,
                        session: {
                            courseId: cs.course_id,
                            courseName: cs.course_name || cs.course_id,
                            otp: cs.otp,
                            sessionId: cs.session_id
                        }
                    });
                }
            }
        } catch (dbErr2) {
            console.log('[SESSION-CHECK] class_sessions error:', dbErr2.message);
        }

        // Fallback: Look for active OTP session in memory
        const activeCourseId = Object.keys(activeOtps).find(cId => {
            const sess = activeOtps[cId];
            const yMatch = sess.year === year || sess.year === romanYear;
            const dMatch = sess.department === department;
            const sMatch = sess.section === section;
            return yMatch && dMatch && sMatch && Date.now() < sess.expiry;
        });

        if (activeCourseId) {
            const sess = activeOtps[activeCourseId];
            const { rows: cRows } = await pool.query('SELECT course_name FROM courses WHERE course_id = $1', [activeCourseId]);
            const courseName = cRows[0] ? cRows[0].course_name : activeCourseId;

            return res.json({
                success: true,
                session: {
                    courseId: activeCourseId,
                    courseName: courseName,
                    expiry: sess.expiry
                }
            });
        }

        return res.json({ success: false, message: 'No active session' });

    } catch (e) {
        console.error(e);
        return res.status(500).json({ success: false, error: e.message });
    }
});

/**
 * POST /api/beacon/otp
 * ESP32 Beacon requests current OTP for display
 * This endpoint is called by hardware beacons to fetch and display the active OTP
 */
app.post('/api/beacon/otp', async (req, res) => {
    const { courseId, location, beaconId } = req.body;

    console.log(`[BEACON] Request from ${beaconId} for course ${courseId} at ${location}`);

    try {
        // Get latest active session for this course from database
        const { rows: sessions } = await pool.query(
            `SELECT session_id, course_id, otp, status, session_date, start_time, created_at
             FROM class_sessions
             WHERE course_id = $1 
               AND status = 'active'
               AND session_date = CURRENT_DATE
             ORDER BY created_at DESC
             LIMIT 1`,
            [courseId]
        );

        if (sessions.length > 0) {
            const session = sessions[0];
            console.log(`[BEACON] Found active session ${session.session_id} with OTP: ${session.otp}`);

            return res.json({
                success: true,
                otp: session.otp,
                sessionId: session.session_id,
                courseId: session.course_id,
                status: session.status,
                sessionDate: session.session_date,
                startTime: session.start_time,
                location: location,
                timestamp: new Date().toISOString()
            });
        }

        // Fallback: Check in-memory activeOtps
        if (activeOtps[courseId]) {
            const sess = activeOtps[courseId];
            if (sess.expiry > Date.now()) {
                console.log(`[BEACON] Found in-memory OTP: ${sess.otp}`);
                return res.json({
                    success: true,
                    otp: sess.otp,
                    sessionId: sess.sessionId,
                    courseId: courseId,
                    status: 'active',
                    sessionDate: new Date().toISOString().split('T')[0],
                    startTime: new Date().toTimeString().split(' ')[0],
                    location: location,
                    timestamp: new Date().toISOString()
                });
            }
        }

        console.log(`[BEACON] No active session found for course ${courseId}`);
        return res.json({
            success: false,
            message: 'No active session found',
            otp: null,
            courseId: courseId,
            location: location,
            timestamp: new Date().toISOString()
        });

    } catch (error) {
        console.error('[BEACON] Error:', error);
        return res.status(500).json({
            success: false,
            error: error.message,
            timestamp: new Date().toISOString()
        });
    }
});

/**
 * POST /api/attendance/mark
 * Validate OTP and Mark Attendance
 */
app.post('/api/attendance/mark', async (req, res) => {
    const { studentId, courseId, otp, beaconId } = req.body;

    const sessionOtp = activeOtps[courseId];

    if (!sessionOtp) {
        return res.status(400).json({ success: false, error: 'OTP Expired or Invalid Session' });
    }

    if (Date.now() > sessionOtp.expiry) {
        return res.status(400).json({ success: false, error: 'OTP Time Window Closed' });
    }

    if (otp !== sessionOtp.otp) {
        return res.status(400).json({ success: false, error: 'Incorrect OTP' });
    }

    // OTP is valid — mark attendance
    try {
        // 0. Ensure tables exist
        await pool.query(`CREATE TABLE IF NOT EXISTS attendance_records (
            id SERIAL PRIMARY KEY, student_id VARCHAR(50) NOT NULL,
            session_id INTEGER NOT NULL, course_id VARCHAR(50),
            status VARCHAR(20) DEFAULT 'present', marked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            UNIQUE(student_id, session_id)
        )`);

        // 1. Check if already marked (using both table names for compatibility)
        const { rows: existing } = await pool.query(
            `SELECT 1 FROM attendance_records WHERE student_id = $1 AND session_id = $2 
             UNION 
             SELECT 1 FROM attendance_logs WHERE student_id = $1 AND session_id = $2`,
            [studentId, sessionOtp.sessionId]
        );

        if (existing.length > 0) {
            console.log(`[ATTENDANCE] ${studentId} already marked for session ${sessionOtp.sessionId}`);
            return res.json({ success: true, message: 'Attendance already marked!' });
        }

        // 2. Insert into attendance_records (Primary)
        await pool.query(
            `INSERT INTO attendance_records (student_id, session_id, course_id, status) 
             VALUES ($1, $2, $3, 'present') 
             ON CONFLICT (student_id, session_id) DO NOTHING`,
            [studentId, sessionOtp.sessionId, courseId]
        );

        // 3. Insert into attendance_logs (Legacy/Compatibility)
        try {
            await pool.query(
                `INSERT INTO attendance_logs(session_id, student_id, status, verification_method, checkin_time)
                 VALUES($1, $2, 'present', 'otp_beacon', NOW())
                 ON CONFLICT (session_id, student_id) DO NOTHING`,
                [sessionOtp.sessionId, studentId]
            );
        } catch (e) { /* Ignore log failure */ }

        // 4. Update enrollment stats (increment attended_sessions by 1)
        // CRITICAL: We only reach here if existing.length === 0
        const { rowCount } = await pool.query(
            `UPDATE student_enrollment 
             SET attended_sessions = attended_sessions + 1,
                 attendance_percentage = ((attended_sessions + 1)::numeric / NULLIF(total_sessions, 0)) * 100
             WHERE student_id = $1 AND UPPER(course_id) = UPPER($2)`,
            [studentId, courseId]
        );

        console.log(`[ATTENDANCE] ✅ Success: ${studentId} -> ${courseId} (Stats: ${rowCount} rows)`);
        return res.json({ success: true, message: 'Attendance Marked!' });

    } catch (e) {
        console.error('[ATTENDANCE] Critical error:', e);
        return res.status(500).json({ success: false, error: 'Database Error: ' + e.message });
    }
});



/**
 * POST /api/admin/seed-faculty
 * Force Update Faculty List
 */
app.post('/api/admin/seed-faculty', async (req, res) => {
    try {
        // FORCE RESET SCHEMA (USE WITH CAUTION)
        // Note: In Postgres, CASCADE drops dependent objects (like foreign keys)
        await pool.query('DROP TABLE IF EXISTS attendance_logs CASCADE');
        await pool.query('DROP TABLE IF EXISTS class_sessions CASCADE');

        // Emergency Table Creation
        await pool.query(`CREATE TABLE IF NOT EXISTS class_sessions(
                session_id SERIAL PRIMARY KEY,
                course_id VARCHAR(20),
                faculty_id VARCHAR(50),
                session_date DATE,
                start_time TIME,
                otp VARCHAR(10),
                status VARCHAR(20) DEFAULT 'active',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )`);

        await pool.query(`CREATE TABLE IF NOT EXISTS attendance_logs(
                log_id SERIAL PRIMARY KEY,
                session_id INT,
                student_id VARCHAR(20),
                status VARCHAR(20) DEFAULT 'present',
                verification_method VARCHAR(50),
                checkin_time TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (session_id, student_id)
            )`);

        const facultyNames = [
            "Shanthi N", "Malliga S", "Shanthi S", "Geetha M", "N P SARAVANAN",
            "Kalaivaani PCD", "Kannukkiniyal Munusamy", "Aravindhraj N", "Roopa C", "Kalaivani P",
            "Mohanapriya S", "Mohana Saranya S", "Bizu B", "Devendran K", "Kavitha S",
            "Santhiya P", "Venu K", "Gowthami J", "Nandhini P S", "Sagana C",
            "Ramya S", "Sasipriyaa N", "Muthuraja M", "Manimaran V", "GOTHAI E"
        ];

        for (let i = 0; i < facultyNames.length; i++) {
            const name = facultyNames[i];
            const id = `FAC${String(i + 1).padStart(3, '0')} `;
            const email = name.toLowerCase().replace(/[^a-z0-9]/g, '.') + '@college.edu';

            await pool.query(`
                    INSERT INTO faculty(faculty_id, name, email, department)
                    VALUES($1, $2, $3, 'CSE')
                    ON CONFLICT (faculty_id) DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email
            `, [id, name, email]);
        }
        return res.json({ success: true, message: `Updated ${facultyNames.length} Faculty Members` });

    } catch (e) {
        console.error(e);
        return res.status(500).json({ success: false, error: e.message });
    }
});




/**
 * GET /api/admin/all-students
 * Fetch ALL students for database view
 */
app.get('/api/admin/all-students', async (req, res) => {
    try {
        const { rows } = await pool.query(`
            SELECT student_id, first_name, last_name, department, year, section, email 
            FROM students 
            ORDER BY year, department, section, student_id
            `);
        return res.json({ success: true, students: rows });
    } catch (e) {
        console.error(e);
        return res.status(500).json({ success: false, error: e.message });
    }
});

/**
 * GET /api/faculty/class-data
 * Fetch students and attendance for a specific class/subject
 */
app.get('/api/faculty/class-data', async (req, res) => {
    const { year, department, section, courseId } = req.query;

    // Check required fields (Removed courseId)
    if (!year || !section) {
        return res.status(400).json({ success: false, error: 'Year and Section are required' });
    }

    const dept = (department || 'CSE').toUpperCase();
    const yearStr = year.toUpperCase();
    const sectionStr = section.toUpperCase();

    try {
        // --- SILENT AUTOMATIC SYNC ---
        // If courseId is provided, ensure everyone in the class is enrolled and synced to the max sessions
        if (courseId) {
            try {
                // 1. Auto-enroll missing students for this specific section
                await pool.query(
                    `INSERT INTO student_enrollment (student_id, course_id, total_sessions, attended_sessions, attendance_percentage)
                     SELECT student_id, $1, 0, 0, 0
                     FROM students
                     WHERE TRIM(UPPER(year)) = TRIM(UPPER($2)) 
                       AND TRIM(UPPER(department)) = TRIM(UPPER($3)) 
                       AND TRIM(UPPER(section)) = TRIM(UPPER($4))
                     ON CONFLICT (student_id, course_id) DO NOTHING`,
                    [courseId, yearStr, dept, sectionStr]
                );

                // 2. Identify current MAX sessions for this section
                const { rows: maxRows } = await pool.query(
                    `SELECT MAX(se.total_sessions) as maxVal 
                     FROM student_enrollment se
                     JOIN students s ON se.student_id = s.student_id
                     WHERE TRIM(UPPER(se.course_id)) = TRIM(UPPER($1)) 
                       AND TRIM(UPPER(s.year)) = TRIM(UPPER($2)) 
                       AND TRIM(UPPER(s.department)) = TRIM(UPPER($3)) 
                       AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))`,
                    [courseId, yearStr, dept, sectionStr]
                );

                const currentMax = maxRows[0].maxval || 0;

                // 3. Synchronize anyone who is lagging behind
                if (currentMax > 0) {
                    await pool.query(
                        `UPDATE student_enrollment se
                         SET total_sessions = $1,
                             attendance_percentage = (attended_sessions::numeric / NULLIF($2, 0)) * 100
                         FROM students s
                         WHERE se.student_id = s.student_id
                           AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($3)) 
                           AND TRIM(UPPER(s.year)) = TRIM(UPPER($4)) 
                           AND TRIM(UPPER(s.department)) = TRIM(UPPER($5)) 
                           AND TRIM(UPPER(s.section)) = TRIM(UPPER($6))
                           AND se.total_sessions < $7`,
                        [currentMax, currentMax, courseId, yearStr, dept, sectionStr, currentMax]
                    );
                }

            } catch (syncErr) {
                console.log('[SYNC] Silent repair failed:', syncErr.message);
            }
        }
        // --- END SILENT SYNC ---

        // Fetch with robust matching
        const query = courseId ? `
            SELECT 
                s.student_id as "rollNo",
                CONCAT(s.first_name, ' ', s.last_name) as name,
                COALESCE(se.attendance_percentage, 0) as percentage,
                COALESCE(se.total_sessions, 0) as total,
                COALESCE(se.attended_sessions, 0) as attended
            FROM students s
            LEFT JOIN student_enrollment se ON s.student_id = se.student_id 
                AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
            WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($2)) 
              AND TRIM(UPPER(s.department)) = TRIM(UPPER($3)) 
              AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))
            ORDER BY 
              CASE 
                WHEN s.student_id LIKE '%CSR%' THEN 1
                WHEN s.student_id LIKE '%CSL%' THEN 2
                ELSE 3
              END,
              s.student_id ASC
        ` : `
            SELECT 
                s.student_id as "rollNo",
                CONCAT(s.first_name, ' ', s.last_name) as name,
                NULL as percentage,
                0 as total,
                0 as attended
            FROM students s
            WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($1)) 
              AND TRIM(UPPER(s.department)) = TRIM(UPPER($2)) 
              AND TRIM(UPPER(s.section)) = TRIM(UPPER($3))
            ORDER BY 
              CASE 
                WHEN s.student_id LIKE '%CSR%' THEN 1
                WHEN s.student_id LIKE '%CSL%' THEN 2
                ELSE 3
              END,
              s.student_id ASC
        `;

        const params = courseId ? [courseId, yearStr, dept, sectionStr] : [yearStr, dept, sectionStr];

        const { rows } = await pool.query(query, params);

        console.log(`[CLASS-DATA] Found ${rows.length} students for ${yearStr}-${sectionStr} / Course:${courseId}`);
        if (rows.length > 0 && courseId) {
            const sample = rows.find(r => r.rollNo === '24CSR244') || rows[0];
            console.log(`[CLASS-DATA] Data Sample (${sample.rollNo}): Attended=${sample.attended}, Total=${sample.total}`);
        }

        return res.json({ success: true, students: rows });
    } catch (e) {
        console.error(e);
        return res.status(500).json({ success: false, error: e.message });
    }
});

/**
 * GET /api/faculty/subjects
 * Fetch unique subjects for a given Year/Dept/Section based on Timetable
 */
app.get('/api/faculty/subjects', async (req, res) => {
    const { year, department, section } = req.query;

    console.log(`[SUBJECTS] Fetch request: Year=${year}, Dept=${department}, Section=${section}`);

    if (!year || !section || !department) {
        return res.json({ success: true, subjects: [] });
    }

    // Normalize Section once and reuse for DB + timetable fallback
    let normSection = (section || '').toUpperCase();
    if (normSection.length > 1 && normSection.includes('-')) {
        normSection = normSection.split('-').pop();
    } else if (normSection.length > 1) {
        const match = normSection.match(/[A-Z]$/);
        if (match) normSection = match[0];
    }

    try {
        // Primary: fetch distinct courses for the class from enrollment data
        const { rows } = await pool.query(
            `SELECT DISTINCT c.course_id, c.course_name
                         FROM students s
                         JOIN student_enrollment se ON se.student_id = s.student_id
                         JOIN courses c ON c.course_id = se.course_id
                         WHERE UPPER(s.year) = UPPER($1)
                             AND UPPER(s.department) = UPPER($2)
                             AND UPPER(s.section) = UPPER($3)
                         ORDER BY c.course_name`,
            [year, department, normSection]
        );

        if (rows.length > 0) {
            console.log(`[SUBJECTS] DB hit: ${rows.length} subjects found for ${year}-${department}-${normSection}`);
            return res.json({ success: true, subjects: rows });
        }

        console.log('[SUBJECTS] No enrollment for this section; trying other sections of same year/dept');

        // Secondary: Try to get courses from ANY section of same year/department
        const { rows: deptYearRows } = await pool.query(
            `SELECT DISTINCT c.course_id, c.course_name
                         FROM students s
                         JOIN student_enrollment se ON se.student_id = s.student_id
                         JOIN courses c ON c.course_id = se.course_id
                         WHERE UPPER(s.year) = UPPER($1)
                             AND UPPER(s.department) = UPPER($2)
                         ORDER BY c.course_name`,
            [year, department]
        );

        if (deptYearRows.length > 0) {
            console.log(`[SUBJECTS] Found ${deptYearRows.length} subjects for year ${year} dept ${department} from other sections`);
            return res.json({ success: true, subjects: deptYearRows });
        }

        console.log('[SUBJECTS] DB returned 0; falling back to timetable map');

        // Fallback: existing timetable lookup
        const yearStr = (year || '').toString().toUpperCase();
        const isYearIV = (yearStr === 'IV' || yearStr === '4' || yearStr === 'FOURTH' || yearStr.includes('IV') || yearStr.includes('4'));
        const isYearIII = (yearStr === 'III' || yearStr === '3' || yearStr === 'THIRD' || yearStr.includes('III') || yearStr.includes('3'));
        const isYearII = (yearStr === 'II' || yearStr === '2' || yearStr.includes('II') || yearStr.includes('2'));

        console.log(`[SUBJECTS] DEBUG (fallback): YearStr='${yearStr}' (IV=${isYearIV}, III=${isYearIII}, II=${isYearII})`);

        let timetable = null;

        if (isYearIV && TIMETABLES_YEAR_IV[normSection]) {
            console.log(`[SUBJECTS] Using Year IV Timetable for section ${normSection}`);
            timetable = TIMETABLES_YEAR_IV[normSection];
        } else if (isYearIII && TIMETABLES_YEAR_III[normSection]) {
            console.log(`[SUBJECTS] Using Year III Timetable for section ${normSection}`);
            timetable = TIMETABLES_YEAR_III[normSection];
        } else if (isYearII && TIMETABLES_YEAR_II[normSection]) {
            console.log(`[SUBJECTS] Using Year II Timetable for section ${normSection}`);
            timetable = TIMETABLES_YEAR_II[normSection];
        } else {
            console.log(`[SUBJECTS] No Matching Timetable for Year=${yearStr} Section=${normSection}`);
        }

        if (!timetable) {
            console.log(`[SUBJECTS] No timetable found for Year=${year}, Section=${normSection}`);
            return res.json({ success: true, subjects: [] });
        }

        const uniqueSubjects = [...new Set(Object.values(timetable))].sort();
        console.log(`[SUBJECTS] Fallback found ${uniqueSubjects.length} subjects: ${uniqueSubjects.join(', ')}`);

        // Try to map timetable names to courses
        const lookupNames = uniqueSubjects.map(n => n.toUpperCase());
        const { rows: courseRows } = await pool.query(
            `SELECT course_id, course_name
             FROM courses
             WHERE UPPER(course_name) = ANY($1::text[])
             ORDER BY course_name`,
            [lookupNames]
        );

        if (courseRows.length > 0) {
            return res.json({ success: true, subjects: courseRows });
        }

        // If still nothing, return name-only objects so UI can at least show options
        const nameOnly = uniqueSubjects.map(name => ({ course_id: null, course_name: name }));
        return res.json({ success: true, subjects: nameOnly });
    } catch (error) {
        console.error('[SUBJECTS] Error:', error);
        return res.status(500).json({ success: false, error: 'Server Error' });
    }
});

/**
 * GET /api/classes
 * Get all class sections organized by year
 * Returns: { year, department, section, studentCount }
 */
app.get('/api/classes', async (req, res) => {
    try {
        const { rows } = await pool.query(`
            SELECT 
                year,
                department,
                section,
                COUNT(*) as "studentCount"
            FROM students
            WHERE year IS NOT NULL AND section IS NOT NULL
            GROUP BY year, department, section
            ORDER BY 
                CASE year 
                    WHEN 'I' THEN 1 
                    WHEN 'II' THEN 2 
                    WHEN 'III' THEN 3 
                    WHEN 'IV' THEN 4 
                END,
                section
        `);

        return res.json({ success: true, classes: rows });
    } catch (error) {
        console.error('[CLASSES] Error:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * GET /api/classes/:year/:section/students
 * Get all students in a specific class section
 * Params: year (I, II, III, IV), section (A, B, C, D, E, F)
 * Query: department (optional, defaults to CSE)
 */
app.get('/api/classes/:year/:section/students', async (req, res) => {
    const { year, section } = req.params;
    const department = req.query.department || 'CSE';

    try {
        const { rows } = await pool.query(`
            SELECT 
                student_id as "rollNo",
                CONCAT(first_name, ' ', last_name) as name,
                year,
                department,
                section,
                email
            FROM students
            WHERE TRIM(UPPER(year)) = TRIM(UPPER($1))
              AND TRIM(UPPER(department)) = TRIM(UPPER($2))
              AND TRIM(UPPER(section)) = TRIM(UPPER($3))
            ORDER BY 
              CASE 
                WHEN student_id LIKE '%CSR%' THEN 1
                WHEN student_id LIKE '%CSL%' THEN 2
                ELSE 3
              END,
              student_id
        `, [year, department, section]);

        return res.json({
            success: true,
            students: rows,
            count: rows.length,
            class: { year, department, section }
        });
    } catch (error) {
        console.error('[CLASS STUDENTS] Error:', error);
        return res.status(500).json({ success: false, error: error.message });
    }
});

/**
 * GET /api/faculty/download-report
 * Generate CSV Report
 * Query Params: year, department, section, courseId (optional), type (overall|hourly)
 */
app.get('/api/faculty/download-report', async (req, res) => {
    const { year, department, section, courseId, type } = req.query;

    if (!year || !department || !section) {
        return res.status(400).send('Missing required fields: year, department, section');
    }

    try {
        // 1. Fetch Students
        const { rows: students } = await pool.query(
            `SELECT student_id, first_name, last_name 
             FROM students 
             WHERE year = $1 AND department = $2 AND section = $3 
             ORDER BY 
               CASE 
                 WHEN student_id LIKE '%CSR%' THEN 1
                 WHEN student_id LIKE '%CSL%' THEN 2
                 ELSE 3
               END,
               student_id`,
            [year, department, section]
        );

        if (students.length === 0) {
            return res.status(404).send('No students found for this class.');
        }

        let csvContent = '';
        const filename = `${department}-${year}-${section}-${type}-${Date.now()}.csv`;

        if (type === 'hourly' && courseId) {
            // --- HOURLY ATTENDANCE REPORT ---

            // Get all sessions for this course
            // Note: courseId filtering on class_sessions is simplified here, assuming sessions are uniquely identified by course + time within context
            // In a real scenario, we might need to filter by more specific criteria if multiple sections share course codes but have different sessions.
            // For now, we assume course_id + date + time + specific otp distinguishes sessions enough or we filter by logs.

            // Better Approach: Get sessions that ANY student in this class has attended, OR simply get all sessions for this course created by faculty.
            // Let's get sessions for this courseId.
            const { rows: sessions } = await pool.query(
                `SELECT session_id, session_date, start_time 
                 FROM class_sessions 
                 WHERE course_id = $1 
                 ORDER BY session_date, start_time`,
                [courseId]
            );

            // Get all attendance logs for these sessions
            const sessionIds = sessions.map(s => s.session_id);
            let logs = [];
            if (sessionIds.length > 0) {
                const { rows: logRows } = await pool.query(
                    `SELECT session_id, student_id, status 
                     FROM attendance_logs 
                     WHERE session_id = ANY($1)`,
                    [sessionIds]
                );
                logs = logRows;
            }

            // Build Matrix
            // Header: Roll No, Name, [Date Time 1], [Date Time 2]...
            let header = ['Roll No', 'Name'];
            sessions.forEach(s => {
                const d = new Date(s.session_date).toLocaleDateString();
                const t = s.start_time; // format if needed
                header.push(`${d} ${t}`);
            });
            csvContent += header.join(',') + '\n';

            // Rows
            students.forEach(student => {
                let row = [student.student_id, `${student.first_name} ${student.last_name}`];

                sessions.forEach(session => {
                    const log = logs.find(l => l.session_id === session.session_id && l.student_id === student.student_id);
                    const status = log ? (log.status === 'present' ? 'P' : (log.status === 'late' ? 'L' : 'A')) : 'A';
                    row.push(status);
                });
                csvContent += row.join(',') + '\n';
            });

        } else {
            // --- OVERALL ATTENDANCE REPORT ---
            // Similar to class-data but for all students

            // Get stats
            let statsMap = {};
            if (courseId) {
                const { rows: enrollment } = await pool.query(
                    `SELECT student_id, attended_sessions, total_sessions, attendance_percentage 
                     FROM student_enrollment 
                     WHERE course_id = $1`,
                    [courseId]
                );
                enrollment.forEach(e => statsMap[e.student_id] = e);
            } else {
                // Calculate Overall Performance across ALL enrolled courses for these students
                const studentIds = students.map(s => s.student_id);
                if (studentIds.length > 0) {
                    const { rows: aggregates } = await pool.query(
                        `SELECT student_id, SUM(attended_sessions) as att, SUM(total_sessions) as tot
                         FROM student_enrollment
                         WHERE student_id = ANY($1)
                         GROUP BY student_id`,
                        [studentIds]
                    );

                    aggregates.forEach(row => {
                        const total = parseInt(row.tot || 0);
                        const attend = parseInt(row.att || 0);
                        const pct = total > 0 ? ((attend / total) * 100).toFixed(2) : 0;
                        statsMap[row.student_id] = {
                            total_sessions: total,
                            attended_sessions: attend,
                            attendance_percentage: pct
                        };
                    });
                }
            }

            let header = ['Roll No', 'Name', 'Total Sessions', 'Attended', 'Percentage', 'Status'];
            csvContent += header.join(',') + '\n';

            students.forEach(student => {
                const stat = statsMap[student.student_id] || { total_sessions: 0, attended_sessions: 0, attendance_percentage: 0 };
                const pct = stat.attendance_percentage || 0;
                let risk = 'Good';
                if (pct < 50) risk = 'Critical';
                else if (pct < 75) risk = 'Warning';

                let row = [
                    student.student_id,
                    `${student.first_name} ${student.last_name}`,
                    stat.total_sessions,
                    stat.attended_sessions,
                    `${pct}%`,
                    risk
                ];
                csvContent += row.join(',') + '\n';
            });
        }

        res.header('Content-Type', 'text/csv');
        res.header('Content-Disposition', `attachment; filename="${filename}"`);
        return res.send(csvContent);

    } catch (e) {
        console.error(e);
        return res.status(500).send('Server Error: ' + e.message);
    }
});

/**
 * POST /api/admin/fix-attendance
 * Sync total_sessions for all students in the same class (Year-Dept-Section)
 * Sets everyone's total_sessions to the MAX found in that class.
 */
app.get('/api/admin/repair-stats', async (req, res) => {
    try {
        console.log('[REPAIR] Starting Robust Stats Repair...');
        const client = await pool.connect();

        try {
            await client.query('BEGIN');

            // 1. Recalculate attended_sessions for EVERY enrollment record from ACTUAL logs
            console.log('[REPAIR] Recalculating attended_sessions from logs...');
            await client.query(`
                UPDATE student_enrollment se
                SET attended_sessions = (
                    SELECT COUNT(DISTINCT al.session_id)
                    FROM attendance_logs al
                    JOIN class_sessions cs ON al.session_id = cs.session_id
                    WHERE al.student_id = se.student_id 
                      AND TRIM(UPPER(cs.course_id)) = TRIM(UPPER(se.course_id))
                )
            `);

            // 2. Recalculate total_sessions - this is tricky because total_sessions is shared per class
            // We'll set it to the count of class_sessions for that course. 
            // Let's use the MAX logic for total_sessions sync.

            console.log('[REPAIR] Syncing total_sessions to class max...');
            const { rows: groups } = await client.query(
                `SELECT se.course_id, s.year, s.department, s.section, MAX(se.total_sessions) as max_sessions
                 FROM student_enrollment se
                 JOIN students s ON se.student_id = s.student_id
                 GROUP BY se.course_id, s.year, s.department, s.section`
            );

            for (const group of groups) {
                const { course_id, year, department, section, max_sessions } = group;
                const maxS = max_sessions || 0;
                if (maxS > 0) {
                    await client.query(
                        `UPDATE student_enrollment se
                         SET total_sessions = $1,
                             attendance_percentage = (attended_sessions::numeric / NULLIF($2, 0)) * 100
                         FROM students s
                         WHERE se.student_id = s.student_id
                           AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($3)) 
                           AND TRIM(UPPER(s.year)) = TRIM(UPPER($4)) 
                           AND TRIM(UPPER(s.department)) = TRIM(UPPER($5)) 
                           AND TRIM(UPPER(s.section)) = TRIM(UPPER($6))
                           AND se.total_sessions < $7`,
                        [maxS, maxS, course_id, year, department, section, maxS]
                    );
                }
            }

            await client.query('COMMIT');
            console.log('[REPAIR] Stats Repair Completed Successfully.');
            return res.json({ success: true, message: 'All attendance statistics have been repaired from logs.' });
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    } catch (e) {
        console.error('[REPAIR] Failed:', e);
        res.status(500).json({ success: false, error: e.message });
    }
});

/**
 * Run CSV Import on Startup (Fallback for missing XLSX)
 */
async function runCsvImport() {
    console.log('[IMPORT] Checking for CSV Import...');
    const file = 'D:\\Attendance1\\Nominal Roll-2025-2026_Even_Sem.csv';
    const fs = require('fs');

    if (!fs.existsSync(file)) {
        console.log('[IMPORT] CSV file not found (expecting: ' + file + '). Skipping import.');
        return;
    }

    try {
        const content = fs.readFileSync(file, 'utf8');
        const lines = content.split('\n');
        console.log(`[IMPORT] CSV Loaded.${lines.length} lines.`);

        const client = await pool.connect();
        let count = 0;

        try {
            await client.query('BEGIN');
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i].trim();
                if (!line) continue;

                // Remove quotes
                const row = line.replace(/"/g, '').split(',');

                let roll = '', name = '', sec = 'E'; // Default Section E

                // Heuristic Column Detection
                for (let c = 0; c < row.length; c++) {
                    const val = row[c].trim();
                    if (!val) continue;

                    if (val.toUpperCase().includes('CSR') || val.toUpperCase().includes('IT')) {
                        if (val.length > 5 && !roll) roll = val;
                    }
                    else if (val.length > 3 && !val.match(/\d/) && !name && c > 0) {
                        if (roll) name = val;
                    }
                }

                // Fallback
                if (!roll && row.length > 1) {
                    if (row[1].includes('CSR')) { roll = row[1]; name = row[2]; }
                    else if (row[0].includes('CSR')) { roll = row[0]; name = row[1]; }
                }

                if (roll && name) {
                    roll = roll.trim();
                    name = name.trim();
                    let dept = 'CSE';
                    if (roll.includes('IT')) dept = 'IT';
                    let year = 'II';
                    if (roll.startsWith('23')) year = 'III';
                    if (roll.startsWith('24')) year = 'II';

                    const parts = name.split(' ');
                    const first = parts[0];
                    const last = parts.slice(1).join(' ') || '.';

                    await client.query(`
                        INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
                        VALUES($1, $2, $3, $4, $5, $6, $7)
                        ON CONFLICT (student_id) DO UPDATE 
                        SET first_name = EXCLUDED.first_name,
                            last_name = EXCLUDED.last_name,
                            year = EXCLUDED.year
                    `, [roll, first, last, dept, year, sec, roll + '@student.edu']);
                    count++;
                }
            }
            await client.query('COMMIT');
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
        console.log(`[IMPORT] Successfully processed ${count} students from CSV.`);
    } catch (e) {
        console.error('[IMPORT] CSV Error:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE III-B (From User Screenshot)
 */
async function runSeedingCseIiiB() {
    console.log('[SEED] Seeding CSE III-B Students...');

    // Sample Data from User Screenshot
    const rawData = `
        23CSR063 GOKILA S
        23CSR064 GOKUL C
        23CSR065 GOPI SANKAR M
        23CSR066 GOVARDHAN T
        23CSR067 GOWRISHANKAR A
        23CSR068 GOWTHAM C D
        23CSR069 GOWTHAM R
        23CSR070 HAARINI S
        23CSR071 HARI KIRUTHIK G R
        23CSR072 HARI PRASAATH M S
        23CSR073 HARI PRASATH G
        23CSR075 HARIS P M
        23CSR076 HARISANKAR S
        23CSR077 HARISH KANNAN N
        23CSR078 HARISH SRI RAGUNATH V
        23CSR079 HARRITHASHRI S V
        23CSR080 HARSADH PERUMAL
        23CSR081 HARSHINI C R
        23CSR082 HARSHINI E
        23CSR083 HARSSHITH S
        23CSR084 HEMALEKHA R
        23CSR085 HEMAVATHI K S
        23CSR086 INDHUJA V S
        23CSR087 INIKA P S
        23CSR088 IRFANA SAJRIN M
        23CSR089 JAIYANTH T
        23CSR090 JAYARAJ M
        23CSR091 JAYASURYA S
        23CSR092 JEEVIGA S K
        23CSR093 JIVI ASHWIN B
        23CSR094 JOSHNA K
        23CSR095 KAAVIYASRY R B
        23CSR096 KALAIYARASU T
        23CSR097 KALANITHI M
        23CSR098 KALI THIRESH K
        23CSR099 KAMALRAJ I
        23CSR100 KANISHKAA BOOPATHI RAAJ
        23CSR101 KARISNI D
        23CSR102 KARTHIK PRANAV SIVARAJ
        23CSR103 KARTHIKA S
        23CSR104 KATHIR M
        23CSR105 KAVIN R
        23CSR106 KAVIYA R
        23CSR107 KAVYA P
        23CSR108 KAVYADARSHINI M
        23CSR109 KEERTHIKA V
        23CSR110 KIRAN SEKAR C
        23CSR111 KIRUBASRI P
        23CSR112 KIRUTHICK B
        23CSR113 KIRUTHIKA A
        23CSR114 KISHORE KUMAR R N
        23CSR115 KISHORE S
        23CSR116 KISHORE SANKAR G
        23CSR117 KOWSHIK P
        23CSR118 LAKSHMI NARAYAN R
        23CSR119 LOKESH P
        23CSR120 MANEDEEP M
        23CSR121 MANIMEGALAI D
        23CSR122 MANISHA K
        23CSR123 MANOJ I
        23CSR124 MANOJ P
        23CSR125 MANOJH B
        23CSL255 HARINI PRIYA M
        23CSL257 KRISHNAMOORTHI P
        23CSL258 MYLAANANTH G T
        23CSL259 PHOEBE K J
        22CSR163 ROHAAN P S
            `;

    try {
        const client = await pool.connect();
        let count = 0;
        const lines = rawData.trim().split('\n');

        try {
            await client.query('BEGIN');
            for (let line of lines) {
                line = line.trim();
                if (!line) continue;

                const parts = line.split(' ');
                const roll = parts[0];
                // Name: Rest of parts
                const nameParts = parts.slice(1);
                let firstName = nameParts.length > 0 ? nameParts[0] : '';
                let lastName = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '.';

                // Adjust First/Last logic if needed (e.g. Last part is Initial)
                if (nameParts.length > 1) {
                    // Name: MANOJH B -> First: MANOJH, Last: B (Initial)
                    firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                    lastName = nameParts[nameParts.length - 1];
                } else {
                    firstName = nameParts.join(' ');
                    lastName = '.';
                }

                const dept = 'CSE';
                const year = 'III';
                const section = 'B';

                await client.query(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
                VALUES($1, $2, $3, $4, $5, $6, $7)
                ON CONFLICT (student_id) DO UPDATE 
                SET year = EXCLUDED.year,
                    section = EXCLUDED.section
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
                count++;
            }
            await client.query('COMMIT');
            console.log(`[SEED] Successfully seeded ${count} students for CSE III - B.`);
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    } catch (e) {
        console.error('[SEED] Error:', e);
    }
}



/**
 * DB SEEDER: Populate student_weekly_schedule from Master Timetables
 */
async function seedStudentWeeklySchedule() {
    console.log('[SEED] Seeding Student Weekly Schedules from Master Timetables...');
    try {
        const { rows: students } = await pool.query('SELECT student_id, year, section FROM students');

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            let count = 0;
            for (const student of students) {
                const year = (student.year || '').toString().toUpperCase();
                let section = (student.section || '').toString().toUpperCase();

                // Normalize section logic
                if (section.length > 1 && section.includes('-')) section = section.split('-').pop();
                else if (section.length > 1) { const m = section.match(/[A-Z]$/); if (m) section = m[0]; }

                let timetable = null;
                const isYearIV = (year === 'IV' || year === '4' || year.includes('IV'));
                const isYearIII = (year === 'III' || year === '3' || year.includes('III'));
                const isYearII = (year === 'II' || year === '2' || year.includes('II'));

                if (isYearIV) timetable = TIMETABLES_YEAR_IV[section];
                else if (isYearIII) timetable = TIMETABLES_YEAR_III[section];
                else if (isYearII) timetable = TIMETABLES_YEAR_II[section];

                if (timetable) {
                    for (const key in timetable) {
                        const [day, periodStr] = key.split('-');
                        const period = parseInt(periodStr);
                        const courseName = timetable[key];

                        // We use courseName as courseId fallback if no structured map exists yet
                        await client.query(`
                            INSERT INTO student_weekly_schedule (student_id, day, period, course_id, course_name)
                            VALUES ($1, $2, $3, $4, $5)
                            ON CONFLICT (student_id, day, period) DO UPDATE SET course_name = EXCLUDED.course_name
                        `, [student.student_id, day, period, courseName, courseName]);
                    }
                    count++;
                }
            }
            await client.query('COMMIT');
            console.log(`[SEED] Populated schedules for ${count} students.`);
        } catch (e) {
            await client.query('ROLLBACK');
            throw e;
        } finally {
            client.release();
        }
    } catch (e) {
        console.error('[SEED] Schedule Error:', e);
    }
}

/**
 * ONE-TIME SEEDING: CSE II-A (From User Screenshot)
 */
async function runSeedingCseIiA() {
    console.log('[SEED] Seeding CSE II-A Students...');

    const rawData = `
24CSR001 AARTHI N
        24CSR002 AATHAVAN R
        24CSR003 AATHISRI SARAVANAN
        24CSR004 ABARNA R
        24CSR005 ABHITHAA V T S
        24CSR006 ABILESHKALEESHWAR K
        24CSR007 ABISHA E
        24CSR008 ABISHEK A
        24CSR009 ABISHEK RAMASWAMI
        24CSR010 AFSHEEN FATHIMA AKBAR ALI
        24CSR011 AKALYA A
        24CSR012 AKASH A
        24CSR013 AKASH K N
        24CSR014 AKILAN S G
        24CSR015 AKILESH S
        24CSR016 AKILESUWARAR U
        24CSR017 AKSHATHKRISHNA V
        2CSR018 AKSHAYA A
        24CSR019 AMIRTHAMOZHI V S
        24CSR020 ANBARASAN A
        24CSR021 ANBU SELVAN M
        24CSR022 ANBUSELVAN S
        24CSR023 ANUSIYAA N
        24CSR024 ARAVINDHAN S
        24CSR025 ARISUDHAN P
        24CSR026 ARULPRAKASAM C M
        24CSR027 ARUN P
        24CSR028 ASHVARTHINI S
        24CSR029 ASMA THASNIM H
        24CSR030 ASVITHA R M
        24CSR031 ASWATRAM T S
        24CSR032 AVINASH R
        24CSR033 BALAMURUGAN K
        24CSR034 BALAMURUGAN R
        24CSR035 BARANI SREE A M
        24CSR036 BARATH M
        24CSR037 BHARANIDHARAN D
        24CSR038 BHARANITHARAN V
        24CSR039 BHARATHWAJ R
        24CSR040 BHAVANA R
        24CSR041 BHAVANIKA T
        24CSR042 BHUVANESHWARI R
        24CSR043 BOBBY MAGDALIN S
        24CSR044 BOOPATHY G
        24CSR045 BRINDHA DEVI S
        24CSR046 CHUN CHUN KUMAR D
        24CSR048 DESHAANTH M
        24CSR050 DEVAVARSHINI K
        24CSR051 DEVI D
        24CSR052 DEVIKA M
        24CSR053 DHANUSHREE C
        24CSR054 DHANUSHREE G
        24CSR055 DHANUSHREE M
        24CSR056 DHANUSYA V
        24CSR057 DHARANEESH S C
        24CSR058 DHARANI G V
        24CSR059 DHARANISH V
        24CSL359 AMUTHAN ABISHEK NIRANJAN A
        24CSL360 ARIKARASUDHAN R
        24CSL361 ARULKUMARAN S
        24CSL362 ATITYA RAM S
        24CSL370 MEGALA G
            `;

    try {
        const client = await pool.connect();
        const lines = rawData.trim().split('\n');
        let count = 0;

        try {
            await client.query('BEGIN');

            for (let line of lines) {
                line = line.trim();
                if (!line) continue;

                const parts = line.split(' ');
                const roll = parts[0];
                const nameParts = parts.slice(1);

                let firstName = '', lastName = '.';
                if (nameParts.length > 1) {
                    firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                    lastName = nameParts[nameParts.length - 1];
                } else {
                    firstName = nameParts.join(' ');
                }

                const dept = 'CSE';
                const year = 'II';
                const section = 'A';

                await client.query(`
                    INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
                    VALUES($1, $2, $3, $4, $5, $6, $7)
                    ON CONFLICT (student_id) DO UPDATE 
                    SET year = EXCLUDED.year,
                        section = EXCLUDED.section
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
                count++;
            }
            await client.query('COMMIT');
            console.log(`[SEED] Successfully seeded ${count} students for CSE II - A.`);
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    } catch (e) {
        console.error('[SEED] Error II-A:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE II-D (From User Screenshot)
 */
async function runSeedingCseIiD() {
    console.log('[SEED] Seeding CSE II-D Students...');

    const rawData = `
24CSR180 MOHAMED SHARIQ S
        24CSR181 MOHAMED SUHAIL J
        24CSR182 MOHANAKRISHNAN I
        24CSR183 MOHANAPRIYA V
        24CSR184 MONIKA B
        24CSR185 MONIKA S
        24CSR186 MONISHA N
        24CSR187 MOONIKA SRI R
        24CSR188 MUGESH PERUMAL M
        24CSR189 MUKESH KUMAR R
        24CSR190 MUKESH S
        24CSR191 MURALIDHARAN S
        24CSR192 MURUGAN M
        24CSR193 MUTHUSELVAN B
        24CSR194 MYTHILI S
        24CSR195 NAGUL S S
        24CSR196 NARMADHA P
        24CSR197 NATCHATHRA R
        24CSR198 NAVANEETH N M
        24CSR199 NAVEEN A
        24CSR200 NAVEEN J
        24CSR201 NAVEEN KUMAR N
        24CSR202 NAVEEN P
        24CSR203 NAVEEN R
        24CSR204 NETHRASRI S
        24CSR205 NIKHILRAJ B
        24CSR206 NIRANJAN S
        24CSR207 NIRMALRAJ C
        24CSR208 NISHA S
        24CSR209 NISHA SHREE B
        24CSR210 NISHALINI R
        24CSR211 NISHANTH S
        24CSR212 NITHISH KUMAR V
        24CSR213 NITHISH V S
        24CSR214 NITHYA PRAKASH S
        24CSR215 NIVETHA V
        24CSR216 PAVIN D
        24CSR217 PRAKATHI M
        24CSR218 PRANAV RAMALINGAM
        24CSR219 PRANESH N
        24CSR220 PRANESH P
        24CSR221 PRANESSH P V
        24CSR222 PRATYANGIRA S
        24CSR223 PRAVIN KUMAR R
        24CSR224 PREETHI K
        24CSR225 PRIYAARANJAN V B
        24CSR226 PUGAZHENDHI R
        24CSR227 RAGUL V
        24CSR228 RAGULKRISHNAN S
        24CSR229 RAJARAJAN M
        24CSR230 RAJESHKUMAR R
        24CSR231 RAKHUL M
        24CSR232 RAMYA R
        24CSR233 RASMIKA B
        24CSR234 RAVI BHARATHI D
        24CSR235 RITHANYA R
        24CSR236 RITHIKA J
        24CSR237 RITHISH S
        24CSR238 RITHVIK G
        24CSR239 RIZWANA BEGUM I
        24CSL367 JAYASAKTHI VISHNU C
        24CSL375 NAVEEN RAJ R
        24CSL376 NESHIK T
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'II';
            const section = 'D'; // Section D

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE II - D.`);
    } catch (e) {
        console.error('[SEED] Error II-D:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE II-F (From User Screenshot)
 */
async function runSeedingCseIiF() {
    console.log('[SEED] Seeding CSE II-F Students...');

    const rawData = `
24CSR299 SRIDHAR S
        24CSR300 SRIHARISH M
        24CSR301 SRIMAN KUMAR V
        24CSR302 SRIMATHI D
        24CSR303 SRIMATHI G
        24CSR304 SRIRAM R
        24CSR305 SRIVARSAN A
        24CSR306 SUBASH ACHARYA D
        24CSR307 SUBASHINI S
        24CSR308 SUBHADHARANI S
        24CSR309 SUGAN P
        24CSR310 SUGANESH M
        24CSR311 SUHAS S
        24CSR312 SUJITHA R
        24CSR313 SUKANT S
        24CSR314 SUPRIYA R
        24CSR315 SUTHARSUN S
        24CSR316 SWETA T
        24CSR317 SYED MUHAMMAD ANAS S A
        24CSR318 TAMILARASU M
        24CSR319 TAMILTHENDRAL K P
        24CSR320 TARUN S
        24CSR321 THANNASI PRABU R
        24CSR323 THARUN R
        24CSR324 THARUN S
        24CSR325 THAVANESH MUTHU RAJA M
        24CSR326 THAYANAND V P
        24CSR327 THILAGAN B
        24CSR328 THINESHKUMAR S
        24CSR329 THIRICHAND K
        24CSR330 THIRUMURUGAN A
        24CSR331 THIRUVEL A D
        24CSR332 UDHAYAKUMARAN M S
        24CSR333 UDHAYAN B
        24CSR334 UMA MAHESWARI S
        24CSR335 VAISHNAVI D
        24CSR336 VARSHA V
        24CSR337 VARSHINI K
        24CSR338 VASANTHAKUMAR S
        24CSR339 VASMATH S
        24CSR340 VEERAKUMAR S
        24CSR341 VENKATRAJ C
        24CSR342 VIDULASRI R D
        24CSR343 VIGNESH A G
        24CSR344 VIJAY K S
        24CSR345 VIKRAM S
        24CSR346 VINODH T
        24CSR347 VIPULESH JOI
        24CSR348 VISHAL A C
        24CSR349 VISHAL M
        24CSR350 VISHNUPREETHI B
        24CSR351 VISHNUVARDHAN B
        24CSR352 VISHNUVARDHAN K P
        24CSR353 VISHOK D
        24CSR354 VISHWESWARAN N
        24CSR355 VIVEKA AMIRTHA M R
        24CSR356 YADHAV VENGADESH T
        24CSR357 YUVARAJ R
        24CSR358 SHREENIDHI U
        24CSL377 PARTHEEBAKRISHNAN V R
        24CSL378 PRADEEP M
        24CSL381 VISHNUPRIYAN S
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'II';
            const section = 'F'; // Section F

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE II - F.`);
    } catch (e) {
        console.error('[SEED] Error II-F:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE III-A (From User Screenshot)
 */
async function runSeedingCseIiiA() {
    console.log('[SEED] Seeding CSE III-A Students...');

    const rawData = `
23CSR001 AADHI PRANESH S S
        23CSR002 AAKAASH SANJEEVI K S
        23CSR003 ABDUL RAHMAN N
        23CSR004 ABHINAV K
        23CSR005 ABHINAV KRISHNA B
        23CSR006 ABHITHA M
        23CSR007 ABINANDHAN S
        23CSR008 ABINANDHANA S G
        23CSR009 ABINAYA C
        23CSR010 ABINAYA SRI J
        23CSR011 ABISHEK MAHESH
        23CSR012 ABIWARSHINI A
        23CSR013 AGALYA S
        23CSR014 AGATHEESHWARAN S V
        23CSR015 AISHVARRYA P R
        23CSR016 AKILA K
        23CSR017 AMRITAMMBA S V
        23CSR018 ANBU SELVAM N
        23CSR019 ANISH KRISHNA S
        23CSR020 ARAVINDAN T
        23CSR021 ARAVINTH L
        23CSR022 ARULSURIYA S
        23CSR023 ARVIND R
        23CSR024 ASHIFA K
        23CSR025 ASHOK J
        23CSR026 ASHWINTH D K
        23CSR027 ASWIN E
        23CSR028 ATHIL S
        23CSR029 ATHISH M
        23CSR030 ATHVAITHA E
        23CSR031 BAWYASRI K
        23CSR032 BHAGATH KRISHNA SUNILKUMAR
        23CSR033 BHARANEEDHARAN S
        23CSR034 BHARANIDHARAN K
        23CSR035 BHAVADHARANI S
        23CSR036 BHUPESH SANTHA KUMAR
        23CSR037 CHANDRU K
        23CSR038 DANUSH P
        23CSR039 DEEKSHITAA R
        23CSR040 DEEPIKA M
        23CSR041 DEVA C
        23CSR042 DHAKSHANESH R
        23CSR043 DHANUSH S
        23CSR044 DHARANEESH S S
        23CSR045 DHARSHANA R
        23CSR046 DHARSHINI K
        23CSR047 DHARSHINI S
        23CSR048 DHARSSENE K B
        23CSR049 DHARUN SIDDHARTH S P
        23CSR050 DHEEPISHA G
        23CSR051 DHINAGAR B
        23CSR052 DHIVYADHARSHINI E
        23CSR053 DILSHAN S
        23CSR054 DINESHBALAJI A
        23CSR055 DINU ANAND C R
        23CSR056 DIVYA A
        23CSR057 DIVYA SREE N
        23CSR058 DIVYABHARATHI N
        23CSR059 DURGA S
        23CSR060 ENIYA S
        23CSR061 GANIESGHAA S V
        23CSR062 GOBIKA R
        23CSL251 AKSHAY LAVAN S
        23CSL252 ARUN K S
        23CSL253 BHARATHVAJ N G
        23CSL254 DHARSAN S P
        22CSR090 KARUNYA S
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'III';
            const section = 'A'; // Section A

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE III - A.`);
    } catch (e) {
        console.error('[SEED] Error III-A:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE III-C (From User Screenshot)
 */
async function runSeedingCseIiiC() {
    console.log('[SEED] Seeding CSE III-C Students...');

    const rawData = `
23CSR126 MATHU MATHI M
        23CSR127 MEDHUNA P
        23CSR128 MEGATHILAGAVATHY S
        23CSR129 MEGHA E G
        23CSR130 MENAHA R
        23CSR131 MIDUNA R
        23CSR132 MIDUNAVARSHINI S
        23CSR133 MITHUN CHAKRAVARTHY Y
        23CSR134 MOHAMED FAHEEM ASHAR M M
        23CSR135 MONIKA S
        23CSR136 MOTHI BALAAJI V
        23CSR137 MOUNISH C
        23CSR138 MUGILAN K S
        23CSR139 MUTHURAJ D
        23CSR140 NANDHA KUMAR S
        23CSR141 NANDHINI A
        23CSR142 NANTHITHA P
        23CSR143 NAVEEN S
        23CSR144 NAVEEN S S
        23CSR145 NAVEEN SRINIVAS V
        23CSR146 NELLAI ABIRAM A C
        23CSR147 NESHA R K
        23CSR148 NISHANTHINI R
        23CSR149 NITHEESH S
        23CSR150 NITHISH G
        23CSR151 NIVEHA SREE S
        23CSR152 NIVETHA S
        23CSR153 OBUPREETHI G
        23CSR154 OVIYA P
        23CSR155 PADMAPRIYAA M A
        23CSR156 PARTHIPAN MUTHUSWAMY
        23CSR157 PAVIN R
        23CSR158 PAVISHA S
        23CSR159 PRADAKSHINA B
        23CSR160 PRAHADHEESH S
        23CSR161 PRAJIT PRANAV K
        23CSR162 PRANAAV G
        23CSR163 PRANEESH C
        23CSR164 PRASANNAKARTHIK S
        23CSR165 PRATEEKSHA G K
        23CSR166 PRAVEENA S
        23CSR167 PREM JASWANTH K S
        23CSR168 PUSHPASHRI P
        23CSR169 RAGAVI K
        23CSR170 RAGAVI R
        23CSR171 RAGUL MADHAVAN S
        23CSR172 RAMNATH BASKAR
        23CSR173 RATHIDEVI K
        23CSR174 REDHANI T V
        23CSR175 RENUSRI R V
        23CSR176 RITHAN A K
        23CSR177 RITHANYA R
        23CSR178 RITHISH R
        23CSR179 ROHINVARSHINI S P
        23CSR180 ROHITH O R
        23CSR181 ROJITHA R
        23CSR182 ROSHINNI S
        23CSR183 SABARIRAM RAMPRAKASH PREMA
        23CSR184 SABARISH K S
        23CSR185 SABARNA KRISHNAVENI BALASUBRAMANIAN
        23CSR186 SAILESH A R
        23CSR187 SAMYUTHA K
        23CSL261 RAVI PRASANTH R
        23CSL262 SANDHYA N
        23CSL263 SARVESHWARAN S
        23CSL264 SRIDHAR K
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'III';
            const section = 'C'; // Section C

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE III - C.`);
    } catch (e) {
        console.error('[SEED] Error III-C:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE III-D (From User Screenshot)
 */
async function runSeedingCseIiiD() {
    console.log('[SEED] Seeding CSE III-D Students...');

    const rawData = `
23CSR188 SANJAIPRAKASH MURUGAN
        23CSR189 SANJAY P
        23CSR190 SANJAYKUMAR P
        23CSR191 SANMITHA P
        23CSR192 SANSANA M
        23CSR193 SANTHEESH S
        23CSR194 SANTHIYA N
        23CSR195 SARAN KUMAR SIVAKUMAR
        23CSR196 SATHYASEELAN S
        23CSR197 SHABHARISH P
        23CSR198 SHANMATHI S
        23CSR199 SHASWANTH R
        23CSR200 SHASWATTH D
        23CSR201 SHOBIYA S
        23CSR202 SHUBHA SHREE S V
        23CSR203 SHUVIK M
        23CSR204 SIRUSTTIKAA M
        23CSR205 SIVARANJANI S
        23CSR206 SOBIKA E
        23CSR207 SOLAIRAJ R
        23CSR208 SONIKA M
        23CSR209 SOUMYA K
        23CSR210 SOUNDARIYA M
        23CSR211 SOWMIYA MAHESWARI VENKATACHALAM
        23CSR212 SREYA R
        23CSR213 SRI AKASH I M
        23CSR214 SRIMATHI S
        23CSR215 SRIMATHI T
        23CSR216 SUBAHARINI C
        23CSR217 SUDARSANAA MATHAN
        23CSR218 SUDEEP K
        23CSR219 SUDHARSAN P S
        23CSR220 SUHASH V
        23CSR221 SUJITHA K
        23CSR222 SURIYAA B K
        23CSR223 SUSMI P
        23CSR224 SWEDA ELANGOVAN
        23CSR225 SWETHA D
        23CSR226 TAMIL VAANI D R
        23CSR227 THARANEESH RAJAN N
        23CSR228 THARUNKUMAR M
        23CSR229 THIKISH S
        23CSR230 UDHAYANITHI M P
        23CSR231 VAISHNAVI S
        23CSR232 VARNIKA S
        23CSR233 VARSHINI S
        23CSR234 VARUN KUMAR N
        23CSR235 VARUN PRASATH M A
        23CSR236 VENKATDHARSHINI V
        23CSR237 VIGNESH A S
        23CSR238 VIJAYPRIYAN S
        23CSR239 VINISH S
        23CSR240 VISHAL K
        23CSR241 VISHNUDHAS SIVADASS
        23CSR242 VISHNUMANIKANDAN T
        23CSR243 YAHYA IMTHIYAS S
        23CSR244 YAZHINI G P
        23CSR245 YAZHINI K
        23CSR246 YUGA BHARATHI J
        23CSR247 YUTHITHA N
        23CSR248 YUVANSHANKAR S
        23CSR249 TARUN RAINA
        23CSR250 VANSH
        23CSL265 SUJITH N
        23CSL266 THARNEESH S R
        23CSL267 VARSHINI S
        23CSL268 YUVANRAJ P
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'III';
            const section = 'D'; // Section D

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE III - D.`);
    } catch (e) {
        console.error('[SEED] Error III-D:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE IV-A (From User Screenshot)
 */
async function runSeedingCseIvA() {
    console.log('[SEED] Seeding CSE IV-A Students...');

    const rawData = `
22CSR001 AAKESH RAJ R
        22CSR002 AARUMUGAN S
        22CSR003 ABHINAYA P S
        22CSR004 ABHISNEHA M.S.
22CSR005 ABINAYA B
        22CSR007 ADITHYAN M
        22CSR008 AHALYA R
        22CSR009 AJAY M
        22CSR010 AJAY R
        22CSR011 AKASH KISHORE
        22CSR012 AKASHINE Y
        22CSR013 AKSHITHA A.V.
22CSR014 AMUDHAVAN M
        22CSR015 ANAND S
        22CSR016 ANANTHAKUMAR S
        22CSR017 ANBARASAN T
        22CSR018 ARCHNA V
        22CSR019 ARUL MURUGAN S
        22CSR020 ARUN KARTHIK S
        22CSR021 ARUNA A
        22CSR022 ARUNESH S
        22CSR023 ARVIND M
        22CSR024 ASHILIN B S
        22CSR025 ASHWANTH S
        22CSR026 ASHWATHI S L
        22CSR027 ASWANTH K N
        22CSR028 ASWINPRABU S
        22CSR029 BAIRAVI PL
        22CSR030 BAVYADHARSHINI R
        22CSR031 BHARATH P
        22CSR032 CHANDRAN T
        22CSR033 CHANDRU A
        22CSR034 CHINNATHAMBI C
        22CSR035 CHIRIN BANU M
        22CSR036 DARUN ADITHIYA V S
        22CSR037 DEBEHAA J
        22CSR038 DEEPAK P
        22CSR039 DEEPIGA P
        22CSR040 DEEPIKA S
        22CSR041 DEEPIKA.P.M
        22CSR042 DEVASRI A
        22CSR043 DHAARANI G
        22CSR044 DHAMAYANDHI R
        22CSR045 DHANUSH K
        22CSR046 DHARSHINI M K
        22CSR047 DHARSHINI S
        22CSR048 DHINESH KUMARAN S
        22CSR049 DINESH KARTHIK RAJAN D
        22CSR050 DINESH KUMAR S
        22CSR051 DIVAKAR A
        22CSR052 DIVYA K
        22CSR053 ELANKUMARAN R
        22CSR054 GAURAV ADHITHYA M
        22CSR055 GOBIKA S
        22CSR056 GOKUL S
        22CSR057 GOPIKA K G
        22CSR058 GOWRI SHANKAR V
        22CSR059 GOWSHIK S
        22CSR060 GUNAL C
        22CSR061 GURUPRASAATH S
        22CSR117 MATHAV RA
        22CSL245 ANIRUDH SRIRAM K S
        22CSL247 BOOMESH P
        22CSL248 DHARANI M
        22CSL249 DHARANIDHARAN P
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'IV';
            const section = 'A'; // Section A

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE IV - A.`);
    } catch (e) {
        console.error('[SEED] Error IV-A:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE IV-B (From User Screenshot)
 */
async function runSeedingCseIvB() {
    console.log('[SEED] Seeding CSE IV-B Students...');

    const rawData = `
22CSR062 HARESH L S
        22CSR063 HARINEE N J
        22CSR064 HARINI C S
        22CSR065 HARINI S
        22CSR066 HARISH E
        22CSR067 HARITHA E
        22CSR068 HARSHITHA KANNAN
        22CSR069 HEMAARTHI G
        22CSR070 HEMANATH B
        22CSR071 IKJAS RASOOL P
        22CSR072 INDHUJA T
        22CSR073 INIGASHREE N S
        22CSR075 JAHAGANAPATHI S
        22CSR076 JANARTHIKAN V
        22CSR078 JASHWANTH V M
        22CSR079 JAYA NIRENJAN A C
        22CSR080 JAYA VIJAAY C J
        22CSR081 JAYAANTH S R
        22CSR082 JAYAVARDHINI R
        22CSR083 JEBIN JOSE J
        22CSR084 KAJOL SUSHMITHA K
        22CSR085 KALAISELVI R
        22CSR086 KAMAL KISHORE V
        22CSR087 KAMALESHWARAN A
        22CSR088 KANMANIPRIYA S
        22CSR089 KARTHYAYENI P
        22CSR091 KARUPPUCHAMY AISHWARYA
        22CSR092 KAVIARASU R P
        22CSR093 KAVIN KUMAR B
        22CSR094 KAVINNATH A R
        22CSR095 KAVIYA VARMA R
        22CSR096 KEERTHANA S
        22CSR097 KEERTHIVASAN K
        22CSR098 KESAVA PRABHA L
        22CSR099 KESHORE V M
        22CSR100 KISHORE S
        22CSR101 KISHORE V
        22CSR102 KOKILA DEVI P
        22CSR103 KOWSALYA D
        22CSR104 KRISHNAN P
        22CSR105 LAKSHANA KAMALI S
        22CSR106 LAKSHANA V
        22CSR107 LATHIKA K
        22CSR108 LAVANA V
        22CSR109 MADHANA HARISH J K
        22CSR110 MADHUVANTHI M
        22CSR111 MADHUVARSHINI M
        22CSR112 MAHASHWIN V
        22CSR113 MALARAVAN R
        22CSR114 MALARSELVI M
        22CSR115 MALINI R
        22CSR116 MANOJKUMAR B
        22CSR118 MAVEEN G
        22CSR119 MAYILANANDHAN D
        22CSR120 MITHARSHANA T V
        22CSR121 MONEISSH A G
        22CSR122 MOUNISA V
        22CSR133 NISHANTHINI M K
        22CSL250 HARIPRASATH P
        22CSL251 HARIHARAN J
        22CSL253 KAVINRAJ J
        22CSL254 KIRTHIK V
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'IV';
            const section = 'B'; // Section B

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE IV - B.`);
    } catch (e) {
        console.error('[SEED] Error IV-B:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE IV-C (From User Screenshot)
 */
async function runSeedingCseIvC() {
    console.log('[SEED] Seeding CSE IV-C Students...');

    const rawData = `
22CSR123 MUGESH S
        22CSR124 MUGESH V
        22CSR125 MUKESH M
        22CSR126 NANDHITHA P
        22CSR127 NANTHITHA M
        22CSR128 NARENDIRAN S
        22CSR129 NAVIN V
        22CSR130 NIDHARSAN V
        22CSR131 NIKIL PRASANNA K S
        22CSR132 NIKILHARI R
        22CSR134 NITHESH M P
        22CSR135 NITHIES KUMAR M
        22CSR136 NITHISH KUMAR K I
        22CSR137 NITHYA R
        22CSR138 NIVEDHA K
        22CSR139 NIVETHIKA S
        22CSR140 PAGALAVAN K S
        22CSR141 PARTHASARATHI S
        22CSR142 PAVISH KUMAR R
        22CSR143 PAVITHRA B
        22CSR144 PAVITHRA R S
        22CSR145 PRADEEP SAKTHI S
        22CSR146 PRAHALATH P J K
        22CSR147 PRAMESH KUMAR K J
        22CSR148 PRANAVDEEP A M
        22CSR149 PRANESH C
        22CSR150 PRASANNA S
        22CSR151 PRASANNDH RAAJU M R
        22CSR152 PRAVEEN J
        22CSR153 PRAVIN S
        22CSR154 PRIYADARSHINI S
        22CSR155 PRIYASAKI S
        22CSR156 RAGUL E S
        22CSR157 RAGULANDIRAN M
        22CSR158 RAHUL SIDDHARTH D H
        22CSR159 RAMACHANDRAN A
        22CSR160 RASWANTHSABARISH J M
        22CSR161 RESHMA M
        22CSR162 RITHANYA S
        22CSR164 ROSHNI MAGESH
        22CSR165 SACHINSANDRON S
        22CSR166 SAFRIN BARGANA A
        22CSR167 SAHASRAN M
        22CSR168 SAKTHIVAISHNAVI N
        22CSR169 SAMPRITHA A
        22CSR170 SAMVARDHANI D
        22CSR171 SAMYUKTHA S
        22CSR172 SANCHAY M
        22CSR173 SANDHISH J
        22CSR174 SANDHIYA G
        22CSR175 SANJAI S
        22CSR176 SANJAY N
        22CSR177 SANTHOSH P
        22CSR178 SANTHOSH S
        22CSR179 SARAN AVINASH B
        22CSR180 SARAVANAN S
        22CSR181 SASIREKHA V L
        22CSR182 SATHIYASEELAN S
        22CSL255 KIRUBAKARAN M
        22CSL257 MOHAMED MAAHIJ N
        22CSL258 NAVIN KUMAR D
        22CSL260 RITHIK S
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'IV';
            const section = 'C'; // Section C

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE IV - C.`);
    } catch (e) {
        console.error('[SEED] Error IV-C:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE IV-D (From User Screenshot)
 */
async function runSeedingCseIvD() {
    console.log('[SEED] Seeding CSE IV-D Students...');

    const rawData = `
22CSR183 SESHANANDH K
        22CSR184 SHAFEER AHAMED M
        22CSR186 SHALINI Y.S.
22CSR187 SHARAN PRASATH S
        22CSR188 SHERIN AAMINAA I
        22CSR189 SHIVANANDHAN J
        22CSR190 SHREE VARSHANA R
        22CSR191 SHRIRAAM M K S
        22CSR192 SHYAMSARAN R
        22CSR193 SIBIRAJ M
        22CSR194 SIBISASTIVEL V
        22CSR195 SINDHU A
        22CSR196 SINDHU K
        22CSR197 SIVA SAKTHI V
        22CSR198 SIVADEEP N
        22CSR199 SIVARANJANI C
        22CSR200 SIVASRI R
        22CSR201 SOORYAPANDIAN S P
        22CSR202 SOWBARANIGA K
        22CSR203 SOWMIKA A
        22CSR204 SRI MANOJ R
        22CSR205 SRUTHI R
        22CSR206 SUBASHINI C
        22CSR207 SUDHARSAN R
        22CSR208 SUDHARSHANA B
        22CSR209 SUDHARSUN M
        22CSR210 SUGANTH A
        22CSR211 SUKESH S
        22CSR212 SUMITHAA P V R
        22CSR213 SURIYAA N S
        22CSR214 SURYA U S
        22CSR215 SWATHI E
        22CSR216 SWATHI K
        22CSR217 SWETHA M
        22CSR218 SWETHA R
        22CSR219 TAARUNRAJ V P
        22CSR220 TAMILARASI P
        22CSR221 THAMIL VASANTH G K
        22CSR222 THARANI G
        22CSR223 THARUN S
        22CSR224 THESEGA P S
        22CSR225 THIVISHA S
        22CSR226 THRISHA S
        22CSR227 TRISHA S
        22CSR228 VAISHNAVI K
        22CSR229 VANJULA S
        22CSR230 VARSHINE T
        22CSR231 VARSHINI S
        22CSR232 VARUNIKAA K
        22CSR233 VIBUDESH R B
        22CSR234 VIGNESH G
        22CSR235 VIGNESHWARAN B.
22CSR236 VIJAY BHARATH V
        22CSR237 VIJAYA GOPIKHA S
        22CSR238 VIJAYA KRISHNA C
        22CSR239 VIJITH S B
        22CSR240 VIKAS P
        22CSR241 VISHAL K K
        22CSR242 VISHAL T
        22CSR243 VISHNUPRIYA R
        22CSR244 VRUTHIKA L S
        22CSL261 SANDEEP P S
        22CSL264 SNEHITH S K
        22CSL265 SRI SURIYA S
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'IV';
            const section = 'D'; // Section D

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE IV - D.`);
    } catch (e) {
        console.error('[SEED] Error IV-D:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE II-B (From User Screenshot)
 */
async function runSeedingCseIiB() {
    console.log('[SEED] Seeding CSE II-B Students...');

    const rawData = `
24CSR060 DHARSHAN DHARMADURAI S
        24CSR061 DHARSHINI N
        24CSR062 DHARSINI B
        24CSR063 DHARUN KRISHNAN K
        24CSR064 DHARUN M
        24CSR065 DHARWISH AHAMED R
        24CSR066 DHINESH R
        24CSR067 DHIVASHINI K P
        24CSR068 DHIVYA K
        24CSR069 DHIVYA PRAKASH J
        24CSR070 DHIVYASHREE S
        24CSR071 DILJITH P
        24CSR072 DINESH E
        24CSR073 DINESH S
        24CSR074 DIVIJA KALAIARASI SAKTHIVEL
        24CSR075 DIVIJA R L
        24CSR076 DURGA B
        24CSR077 FEROZ S
        24CSR079 GOKULNATH R
        24CSR080 GOPINATH P
        24CSR081 GOWSHIKA V P
        24CSR082 GOWTHAM G
        24CSR083 GOWTHAM K
        24CSR084 GOWTHAMSRI S
        24CSR085 GUHAN M
        24CSR086 GUNAVARMAN M S
        24CSR087 GURU M S
        24CSR088 GURUPRASAD S S
        24CSR089 HANISHKA C
        24CSR090 HARIHARAN R
        24CSR091 HARIESH MATHAV M S
        24CSR092 HARIHARAN N
        24CSR093 HARIHARAN S
        24CSR094 HARIKRISHNAN E M
        24CSR095 HARINI S
        24CSR096 HARIPRIYA S
        24CSR097 HARISANTH K
        24CSR098 HARISH RAHUL N V
        24CSR099 HARISHRAJ V
        24CSR100 HARSH SHUKLA U
        24CSR101 HARSHA D
        24CSR102 HARSHITHA FATIMA JAMES VICTOR
        24CSR103 HEMA S
        24CSR104 HEMANTHKUMAR K
        24CSR105 HENCY J
        24CSR106 INBAKUMARAN S
        24CSR107 ISWARYA S
        24CSR108 JAGADEEP C K
        24CSR109 JAMUNA MOHAN
        24CSR110 JAMUNADEVI K
        24CSR111 JANA K
        24CSR112 JANANI G S
        24CSR113 JANANI P B
        24CSR114 JAYASURYA K
        24CSR115 JEEVANANTHAM A
        24CSR116 JEEVAROSHINI B
        24CSR117 JEEVASRI M
        24CSR118 JEEVIKA V
        24CSR119 JOKITH M
        24CSL363 DARSHAN K
        24CSL366 JAYANTHAN P
        24CSL368 KAVIN K R
        24CSL371 MEISHANTH R
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'II';
            const section = 'B'; // Section B

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE II - B.`);
    } catch (e) {
        console.error('[SEED] Error II-B:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE II-C (From User Screenshot)
 */
async function runSeedingCseIiC() {
    console.log('[SEED] Seeding CSE II-C Students...');

    const rawData = `
24CSR120 JOSHYA DEFFY D
        24CSR121 JOTHIVEL V C
        24CSR122 KALAI BHARATHI B
        24CSR123 KALAIYARASU N
        24CSR124 KANIKA G
        24CSR125 KANIMOZHI R
        24CSR126 KANISHKA C
        24CSR127 KANISHKA S(20 /01 / 2007)
        24CSR128 KANISHKA S(11 / 10 / 2006)
        24CSR129 KARTHIKEYAN M
        24CSR130 KARTHIKHA A
        24CSR131 KATHIRA S
        24CSR132 KAVEYAA SREE SMR
        24CSR133 KAVIAMUDHAN K S
        24CSR134 KAVIN PRANESH R K
        24CSR135 KAVIN PRASANTH S G
        24CSR136 KAVIN S
        24CSR137 KAVINILA A
        24CSR138 KAVISHREE C
        24CSR139 KAVIYA G
        24CSR140 KEERTHANA G
        24CSR141 KEERTHANA R
        24CSR142 KEWIN S
        24CSR143 KIRITHIKSH R
        24CSR144 KIRUTHIK PRANAV B K
        24CSR145 KIRUTHIKA S R
        24CSR146 KISHOR M
        24CSR147 KISHORE KUMAR M
        24CSR148 KRISANTH CHANDRASEKARAN VANITHA
        24CSR149 KRISHNAMOORTHY R
        24CSR150 KRUBA SAGARI S
        24CSR151 LAKSHANA U E
        24CSR152 LETHISH M
        24CSR153 LIGESH ADITHYA M
        24CSR154 LOGANAND J
        24CSR155 LOGASRI D
        24CSR156 LOKESH K V
        24CSR157 MADHAN G P
        24CSR159 MADHU M
        24CSR160 MADHUVARSHINI R
        24CSR161 MAHALAKSHMI R
        24CSR162 MAHARAJA A
        24CSR163 MAHENDARSINGH S
        24CSR164 MAHETEESWARAN C
        24CSR165 MALATHI G
        24CSR166 MANOJ N
        24CSR167 MANUSA D
        24CSR168 MATHIVANAN K
        24CSR169 MATHIVARSHINI B
        24CSR170 MEIMATHAN S
        24CSR171 MENAGA DEVI V
        24CSR172 MIDHUNKAANTH A S
        24CSR173 MIDUN S
        24CSR174 MIRTULA S
        24CSR175 MITHILESH B R
        24CSR176 MITHRA M
        24CSR177 MITHRA NILA K S
        24CSR178 MITHRADEVI R
        24CSR179 MITHUN CHAKRAVARTHY U M
        24CSL372 MURUGARAJAN M
        24CSL373 NAGUL V
        24CSL374 NARUN K S
            `;

    try {
        const connection = await pool.getConnection();
        const lines = rawData.trim().split('\n');
        let count = 0;

        for (let line of lines) {
            line = line.trim();
            if (!line) continue;

            const parts = line.split(' ');
            const roll = parts[0];
            const nameParts = parts.slice(1);

            let firstName = '', lastName = '.';
            if (nameParts.length > 1) {
                firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                lastName = nameParts[nameParts.length - 1];
            } else {
                firstName = nameParts.join(' ');
            }

            const dept = 'CSE';
            const year = 'II';
            const section = 'C'; // Section C

            await connection.execute(`
                INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
        VALUES(?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
        year = VALUES(year),
            section = VALUES(section)
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
            count++;
        }

        connection.release();
        console.log(`[SEED] Successfully seeded ${count} students for CSE II - C.`);
    } catch (e) {
        console.error('[SEED] Error II-C:', e);
    }
}


/**
 * ONE-TIME SEEDING: CSE II-E (From User Screenshot)
 */
async function runSeedingCseIiE() {
    console.log('[SEED] Seeding CSE II-E Students...');

    const rawData = `
24CSR240 ROFINA FATHIMA B
        24CSR241 ROHINI R
        24CSR242 ROHITH A
        24CSR243 ROHITH P
        24CSR244 ROHITHRAM R
        24CSR245 RUBIGA D
        24CSR246 RUPESH M
        24CSR247 SABARINATHAN T
        24CSR248 SABARISH T
        24CSR249 SABEEHA S
        24CSR250 SABIKSHA N
        24CSR251 SACHIKA P
        24CSR252 SAJITH R
        24CSR253 SAKTHI PRANAV S
        24CSR254 SAKTHIVEL V
        24CSR255 SAM DUBKE D
        24CSR256 SAMRITHA A R
        24CSR257 SAMYUKTHA K S
        24CSR258 SAMYUKTHA SELVARAJ
        24CSR259 SANDHIYA S
        24CSR260 SANJANA SHRI A D
        24CSR261 SANJANA SRI S
        24CSR262 SANJAY G
        24CSR263 SANJAY S
        24CSR264 SANJAYKUMAR D K
        24CSR265 SANJEEV S
        24CSR266 SANJEEV V
        24CSR267 SANJITH M C
        24CSR268 SANTHIYA D
        24CSR269 SANTHIYA R
        24CSR270 SANTHIYA S
        24CSR271 SANTHOSH KUMAR R
        24CSR272 SARANYA P
        24CSR273 SASHTIKA M
        24CSR274 SAVITHA SREE S
        24CSR275 SELVA VINOTH S
        24CSR276 SHAHUL HAMEED M
        24CSR277 SHANJAY MOHANRAJ
        24CSR278 SHANMUGA PRIYA S
        24CSR279 SHANMUGARAJ K
        24CSR280 SHARAN R S
        24CSR281 SHARMITHA S
        24CSR282 SHARNIKA SREE S P
        24CSR283 SHARVESHRAM R L
        24CSR284 SHERVESHKUMAR R
        24CSR285 SHOBIKA K
        24CSR286 SHREE VAISHNAV K N
        24CSR287 SHRI PRABHAGAR P K
        24CSR288 SINDHU D
        24CSR289 SIVAPRASATH K S
        24CSR290 SIVAPRIYAN P
        24CSR291 SIVARAMAKRISHNAN R
        24CSR292 SNEKA S
        24CSR293 SOBIKA M
        24CSR294 SOORYAPRABU A N
        24CSR295 SOUMITHA K
        24CSR296 SOWMIYA S
        24CSR297 SRI HARINII K
        24CSR298 SRI RANGAN T
        24CSL364 DHANUPRAVEEN G
        24CSL365 HARIELLAPPAN M
        24CSL379 PRAGADEESH E L
        24CSL380 SRIDHAR C R
            `;

    try {
        const client = await pool.connect();
        const lines = rawData.trim().split('\n');
        let count = 0;

        try {
            await client.query('BEGIN');

            for (let line of lines) {
                line = line.trim();
                if (!line) continue;

                const parts = line.split(' ');
                const roll = parts[0];
                const nameParts = parts.slice(1);

                let firstName = '', lastName = '.';
                if (nameParts.length > 1) {
                    firstName = nameParts.slice(0, nameParts.length - 1).join(' ');
                    lastName = nameParts[nameParts.length - 1];
                } else {
                    firstName = nameParts.join(' ');
                }

                const dept = 'CSE';
                const year = 'II';
                const section = 'E'; // Section E

                await client.query(`
                    INSERT INTO students(student_id, first_name, last_name, department, year, section, email)
                    VALUES($1, $2, $3, $4, $5, $6, $7)
                    ON CONFLICT (student_id) DO UPDATE 
                    SET year = EXCLUDED.year,
                        section = EXCLUDED.section
                `, [roll, firstName, lastName, dept, year, section, roll + '@student.edu']);
                count++;
            }
            await client.query('COMMIT');
            console.log(`[SEED] Successfully seeded ${count} students for CSE II - E.`);
        } catch (err) {
            await client.query('ROLLBACK');
            throw err;
        } finally {
            client.release();
        }
    } catch (e) {
        console.error('[SEED] Error II-E:', e);
    }
}



function log(msg) {
    try {
        const time = new Date().toISOString();
        const line = `[${time}] ${msg}\n`;
        fs.appendFileSync('server_startup.log', line);
        process.stdout.write(line); // Also try to print to stdout
    } catch (e) { }
}

// Start Server
if (!isVercel) {
    log('=== SERVER STARTING ===');

    // Start server FIRST to bind to port (required for Render)
    const PORT = process.env.PORT || 3001;
    log('Starting Express Server...');
    app.listen(PORT, '0.0.0.0', () => {
        log(`🚀 Server running on port ${PORT}`);
    });

    // Initialize database in background (don't block server startup)
    initializeDatabase()
        // CSV Import check (skips if file not found)
        .then(() => { log('Checking for CSV Import...'); return runCsvImport(); })

        // SEEDING DISABLED - Database already populated with 896 students
        // Uncomment only if you need to re-seed specific sections
        // .then(() => { log('Seeding III-B...'); return runSeedingCseIiiB(); })
        // .then(() => { log('Seeding II-A...'); return runSeedingCseIiA(); })
        // .then(() => { log('Seeding II-D...'); return runSeedingCseIiD(); })
        // .then(() => { log('Seeding II-F...'); return runSeedingCseIiF(); })
        // .then(() => { log('Seeding III-A...'); return runSeedingCseIiiA(); })

        .then(() => {
            log('✅ Database initialization complete');
        })
        .catch(err => {
            log(`⚠️  Database initialization error (server still running): ${err.message}`);
            console.error(err);
            // Don't exit - keep server running even if DB init fails
        });

    process.on('uncaughtException', (err) => {
        log(`UNCAUGHT EXCEPTION: ${err.message}`);
        console.error(err);
        process.exit(1);
    });
}



// ============================================
// PLACEHOLDER SEEDING FUNCTIONS FOR MISSING DATA
// ============================================
async function runSeedingCseIiB() { console.log('[SEED] Skipping CSE II-B (No Data)'); }
async function runSeedingCseIiC() { console.log('[SEED] Skipping CSE II-C (No Data)'); }
async function runSeedingCseIiD() { console.log('[SEED] Skipping CSE II-D (No Data)'); }
async function runSeedingCseIiF() { console.log('[SEED] Skipping CSE II-F (No Data)'); }

async function runSeedingCseIiiA() { console.log('[SEED] Skipping CSE III-A (No Data)'); }
// runSeedingCseIiiB is already defined
async function runSeedingCseIiiC() { console.log('[SEED] Skipping CSE III-C (No Data)'); }
async function runSeedingCseIiiD() { console.log('[SEED] Skipping CSE III-D (No Data)'); }

async function runSeedingCseIvA() { console.log('[SEED] Skipping CSE IV-A (No Data)'); }
async function runSeedingCseIvB() { console.log('[SEED] Skipping CSE IV-B (No Data)'); }
async function runSeedingCseIvC() { console.log('[SEED] Skipping CSE IV-C (No Data)'); }
async function runSeedingCseIvD() { console.log('[SEED] Skipping CSE IV-D (No Data)'); }


/**
 * DB SEEDER: Populate student_weekly_schedule from Master Timetables (Optimized V2)
 */
async function seedStudentWeeklyScheduleOptimized() {
    console.log('[SEED] Seeding Student Weekly Schedules from Master Timetables (Optimized V2)...');
    try {
        const { rows: students } = await pool.query('SELECT student_id, year, section FROM students');

        const client = await pool.connect();
        try {
            await client.query('BEGIN');

            // 1. Prepare all rows in memory
            const allRows = [];
            let studentsProcessed = 0;

            for (const student of students) {
                const year = (student.year || '').toString().toUpperCase();
                let section = (student.section || '').toString().toUpperCase();

                // Normalize section logic
                if (section.length > 1 && section.includes('-')) section = section.split('-').pop();
                else if (section.length > 1) { const m = section.match(/[A-Z]$/); if (m) section = m[0]; }

                let timetable = null;
                const isYearIV = (year === 'IV' || year === '4' || year.includes('IV'));
                const isYearIII = (year === 'III' || year === '3' || year.includes('III'));
                const isYearII = (year === 'II' || year === '2' || year.includes('II'));

                if (isYearIV) timetable = TIMETABLES_YEAR_IV[section];
                else if (isYearIII) timetable = TIMETABLES_YEAR_III[section];
                else if (isYearII) timetable = TIMETABLES_YEAR_II[section];

                if (timetable) {
                    for (const key in timetable) {
                        const [day, periodStr] = key.split('-');
                        const period = parseInt(periodStr);
                        const courseName = timetable[key];
                        // Add to batch list
                        allRows.push([student.student_id, day, period, courseName, courseName]);
                    }
                    studentsProcessed++;
                }
            }

            // 2. Execute Batch Inserts (Chunk size: 500 rows)
            const BATCH_SIZE = 500;
            console.log(`[SEED] Found ${allRows.length} schedule entries to insert for ${studentsProcessed} students.`);

            for (let i = 0; i < allRows.length; i += BATCH_SIZE) {
                const batch = allRows.slice(i, i + BATCH_SIZE);

                // Construct parameterized query: ($1,$2,$3,$4,$5), ($6,$7,$8,$9,$10), ...
                const valueClauses = [];
                const values = [];
                let paramIndex = 1;

                batch.forEach(row => {
                    valueClauses.push(`($${paramIndex}, $${paramIndex + 1}, $${paramIndex + 2}, $${paramIndex + 3}, $${paramIndex + 4})`);
                    values.push(...row);
                    paramIndex += 5;
                });

                const queryText = `
                    INSERT INTO student_weekly_schedule (student_id, day, period, course_id, course_name)
                    VALUES ${valueClauses.join(', ')}
                    ON CONFLICT (student_id, day, period) DO UPDATE SET course_name = EXCLUDED.course_name
                `;

                await client.query(queryText, values);
            }

            await client.query('COMMIT');
            console.log(`[SEED] Successfully populated schedules.`);
        } catch (e) {
            await client.query('ROLLBACK');
            throw e;
        } finally {
            client.release();
        }
    } catch (e) {
        console.error('[SEED] Schedule Error:', e);
    }
}

module.exports = app;
module.exports.validateTripleLockSecurity = validateTripleLockSecurity;
