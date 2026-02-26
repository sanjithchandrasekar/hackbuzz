console.log('--- SERVER STARTING ---');
const path = require('node:path');
const dotenv = require('dotenv');
// Point to .env in the root of the backend folder (one level up from src)
dotenv.config({ path: path.join(__dirname, '../.env'), override: true });

console.log('Loaded DATABASE_URL host:', process.env.DATABASE_URL?.split('@')[1]);
console.log('Loaded PORT:', process.env.PORT);

const express = require('express');
const { Pool } = require('pg');
const crypto = require('node:crypto');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const helmet = require('helmet');
const compression = require('compression');
const QRCode = require('qrcode');
const fs = require('node:fs');
const util = require('node:util');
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

        // SECURITY: Prevent same device from marking attendance for multiple students in one session
        const { rows: deviceUsed } = await pool.query(
            'SELECT student_id FROM attendance_logs WHERE session_id = $1 AND device_fingerprint = $2',
            [sessionId, deviceFingerprint]
        );

        if (deviceUsed.length > 0) {
            console.log(`[CHECK-IN] ✗ PROXY ATTEMPT DETECTED! Device already used by student ${deviceUsed[0].student_id} in session ${sessionId}`);

            // Log proxy attempt as fraud alert with both student details
            await logFraudAlert(pool, {
                alertType: 'proxy_attempt',
                studentId: studentId,
                sessionId: sessionId,
                deviceFingerprint: deviceFingerprint,
                severity: 'critical',
                description: `PROXY ATTEMPT: Student ${studentId} tried to mark attendance using device already used by ${deviceUsed[0].student_id}`
            });

            return res.status(403).json({
                success: false,
                error: 'This device has already been used to mark attendance for this session. Each student must use their own device.'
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
        // let serverIP = req.headers.host?.split(':')[0] || '192.168.1.6';
        // if (serverIP === 'localhost' || serverIP === '127.0.0.1') {
        //     serverIP = '192.168.1.6'; // Your computer's local IP
        // }
        // const baseUrl = `http://${serverIP}:3001`; // Frontend port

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
 * GET /api/faculty/proxy-alerts
 * Get proxy attempt alerts for faculty's active session
 */
app.get('/api/faculty/proxy-alerts', async (req, res) => {
    const { sessionId } = req.query;

    try {
        const { rows } = await pool.query(
            `SELECT 
                fa.alert_id,
                fa.student_id as "studentId",
                s.first_name || ' ' || COALESCE(s.last_name, '') as "studentName",
                s.roll_number as "rollNumber",
                fa.description,
                fa.created_at as "timestamp",
                fa.status
             FROM fraud_alerts fa
             LEFT JOIN students s ON fa.student_id = s.student_id
             WHERE fa.alert_type = 'proxy_attempt'
               AND ($1::integer IS NULL OR fa.session_id = $1)
               AND fa.created_at >= CURRENT_DATE
             ORDER BY fa.created_at DESC
             LIMIT 50`,
            [sessionId || null]
        );
        return res.json({ success: true, alerts: rows });
    } catch (error) {
        console.error('[FACULTY] Proxy alerts error:', error);
        return res.json({ success: true, alerts: [] });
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
 * POST /api/auth/unified
 * Unified login endpoint for Student, Faculty, and Admin
 */
app.post('/api/auth/unified', async (req, res) => {
    const { identifier, password } = req.body;
    let id = identifier ? identifier.trim() : null;

    if (!id) return res.status(400).json({ success: false, error: 'Username/ID is required' });

    console.log(`[UNIFIED LOGIN] Attempt for: '${id}'`);

    try {
        // 1. Check Admin (Hardcoded for now, can be moved to DB)
        if (id.toLowerCase() === 'admin' && password === 'admin') {
            console.log('[LOGIN SUCCESS] Admin Access');
            return res.json({ success: true, role: 'admin', user: { name: 'System Admin' } });
        }

        // 2. Check Faculty Table (Case-Insensitive name or exact ID)
        const { rows: facultyRows } = await pool.query(
            'SELECT * FROM faculty WHERE name ILIKE $1 OR faculty_id = $1',
            [id]
        );
        if (facultyRows.length > 0) {
            console.log(`[LOGIN SUCCESS] Faculty: ${facultyRows[0].name}`);
            return res.json({ success: true, role: 'faculty', user: facultyRows[0] });
        }

        // 3. Check Student Table (Roll Number)
        const rollNo = id.toUpperCase();
        const { rows: studentRows } = await pool.query(
            `SELECT s.*, 
             NOT EXISTS(SELECT 1 FROM student_enrollment se WHERE se.student_id = s.student_id AND se.status = 'active') as "isFirstTime"
             FROM students s 
             WHERE s.student_id = $1`,
            [rollNo]
        );
        if (studentRows.length > 0) {
            const student = studentRows[0];
            const fullName = `${student.first_name || ''} ${student.last_name || ''}`.trim();
            console.log(`[LOGIN SUCCESS] Student: ${fullName}`);
            return res.json({
                success: true,
                role: 'student',
                user: {
                    studentId: student.student_id,
                    name: fullName,
                    department: student.department || 'CSE',
                    year: student.year || 'N/A',
                    section: student.section || 'A'
                },
                isFirstTime: student.isFirstTime
            });
        }

        // 4. Default: User not found
        console.log(`[LOGIN FAILED] User '${id}' not found in any table.`);
        return res.status(401).json({ success: false, error: 'Unauthorized: User not found' });

    } catch (err) {
        console.error('[UNIFIED LOGIN ERROR]:', err);
        return res.status(500).json({ success: false, error: 'Server authentication error' });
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
            `INSERT INTO courses (course_id, course_name, department, credits, is_active, min_attendance_percentage) 
                 VALUES ($1, $2, $3, $4, true, 75.00)`,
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

            // 1. Students Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS students (
                    student_id VARCHAR(20) PRIMARY KEY,
                    first_name VARCHAR(100),
                    last_name VARCHAR(100),
                    email VARCHAR(100) UNIQUE,
                    department VARCHAR(50),
                    year VARCHAR(10),
                    class_name VARCHAR(50),
                    section VARCHAR(10),
                    device_fingerprint VARCHAR(255),
                    is_active BOOLEAN DEFAULT TRUE,
                    device_registered_at TIMESTAMP,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Ensure all columns exist in students (Migration for older versions)
            const studentCols = [
                { name: 'department', type: 'VARCHAR(50)' },
                { name: 'year', type: 'VARCHAR(10)' },
                { name: 'class_name', type: 'VARCHAR(50)' },
                { name: 'section', type: 'VARCHAR(10)' },
                { name: 'is_active', type: 'BOOLEAN DEFAULT TRUE' },
                { name: 'device_fingerprint', type: 'VARCHAR(255)' },
                { name: 'device_registered_at', type: 'TIMESTAMP' }
            ];

            for (const col of studentCols) {
                try {
                    await client.query(`SELECT ${col.name} FROM students LIMIT 1`);
                } catch (err) {
                    if (err.code === '42703') { // undefined_column
                        console.log(`[DB] Adding missing column ${col.name} to students table...`);
                        await client.query(`ALTER TABLE students ADD COLUMN ${col.name} ${col.type}`);
                    }
                }
            }

            // 2. Faculty Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS faculty (
                    faculty_id VARCHAR(20) PRIMARY KEY,
                    name VARCHAR(100) NOT NULL,
                    email VARCHAR(100) UNIQUE,
                    department VARCHAR(50),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // 3. Courses Table
            await client.query(`
                CREATE TABLE IF NOT EXISTS courses (
                    course_id VARCHAR(20) PRIMARY KEY,
                    course_name VARCHAR(100) NOT NULL,
                    short_name VARCHAR(50),
                    department VARCHAR(50),
                    credits INT DEFAULT 3,
                    instructor_name VARCHAR(100),
                    is_active BOOLEAN DEFAULT TRUE,
                    min_attendance_percentage DECIMAL(5, 2) DEFAULT 75.00,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // 4. Student Enrollment Table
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

            // 5. Class Sessions & Active Sessions
            await client.query(`
                CREATE TABLE IF NOT EXISTS class_sessions (
                    session_id SERIAL PRIMARY KEY,
                    course_id VARCHAR(20),
                    faculty_id VARCHAR(50), 
                    session_date DATE,
                    start_time TIME,
                    end_time TIME,
                    otp VARCHAR(10),
                    status VARCHAR(20) DEFAULT 'active',
                    current_qr_hash VARCHAR(255),
                    qr_hash_generated_at TIMESTAMP,
                    checkin_window_minutes INT DEFAULT 15,
                    beacon_id VARCHAR(50),  
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            await client.query(`
                CREATE TABLE IF NOT EXISTS sessions (
                    session_id SERIAL PRIMARY KEY,
                    faculty_id VARCHAR(20),
                    course_id VARCHAR(20),
                    class_name VARCHAR(50),
                    section VARCHAR(10),
                    otp VARCHAR(10),
                    status VARCHAR(20) DEFAULT 'active',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    expires_at TIMESTAMP
                )
            `);

            await client.query(`
                CREATE TABLE IF NOT EXISTS active_sessions (
                    student_id VARCHAR(20) PRIMARY KEY,
                    proximity VARCHAR(50),
                    last_heartbeat TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // 6. Attendance Logs & Records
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

            await client.query(`
                CREATE TABLE IF NOT EXISTS attendance_records (
                    id SERIAL PRIMARY KEY,
                    student_id VARCHAR(50) NOT NULL,
                    session_id INTEGER NOT NULL,
                    course_id VARCHAR(50),
                    device_fingerprint VARCHAR(255),
                    status VARCHAR(20) DEFAULT 'present',
                    marked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(student_id, session_id)
                )
            `);

            // 7. Academic Tables (Timetables, etc.)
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

            await client.query(`
                CREATE TABLE IF NOT EXISTS class_timetables (
                    id SERIAL PRIMARY KEY,
                    academic_year VARCHAR(20),
                    section VARCHAR(10),
                    day VARCHAR(15),
                    period INTEGER,
                    course_id VARCHAR(20),
                    course_name VARCHAR(50),
                    UNIQUE(academic_year, section, day, period)
                )
            `);

            // 8. Infrastructure Tables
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

            console.log('Database initialized successfully');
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

        // 2. Determine Academic Year and Fetch Timetable from Database
        const yearStr = (student.year || '').toString().toUpperCase();
        let section = (student.section || '').toUpperCase();
        if (section.length > 1 && section.includes('-')) section = section.split('-').pop();
        else if (section.length > 1) { const m = section.match(/[A-Z]$/); if (m) section = m[0]; }

        const isYearIV = yearStr.includes('IV') || yearStr === '4';
        const isYearIII = yearStr.includes('III') || yearStr === '3';

        let acadYear = 'II';
        if (isYearIV) acadYear = 'IV';
        else if (isYearIII) acadYear = 'III';

        let { rows: timetableRows } = await pool.query(
            'SELECT day, period, course_name FROM class_timetables WHERE academic_year = $1 AND section = $2',
            [acadYear, section]
        );

        // Fallback to Section A if no timetable found for specific section
        if (timetableRows.length === 0) {
            console.log(`[DEBUG] No schedule found for ${acadYear} ${section}, falling back to section A`);
            const { rows: fallbackRows } = await pool.query(
                'SELECT day, period, course_name FROM class_timetables WHERE academic_year = $1 AND section = $2',
                [acadYear, 'A']
            );
            timetableRows = fallbackRows;
        }

        let timetable = {};
        timetableRows.forEach(r => {
            timetable[`${r.day}-${r.period}`] = r.course_name;
        });

        // 3. Get Attendance Stats (Courses) - Use same query logic as api/index.js for consistency
        const { rows: courses } = await pool.query(`
            SELECT 
                MAX(se.course_id) as course_id,
                COALESCE(MAX(c.course_name), MAX(se.course_id)) as course_name,
                MAX(COALESCE(se.total_sessions, 0)) as total_sessions,
                MAX(COALESCE(se.attended_sessions, 0)) as attended_sessions,
                MAX(COALESCE(se.attendance_percentage, 0)) as attendance_percentage
            FROM student_enrollment se
            LEFT JOIN courses c ON UPPER(se.course_id) = UPPER(c.course_id)
            WHERE se.student_id = $1
            GROUP BY UPPER(se.course_id)
            ORDER BY MAX(se.course_id)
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
    const deptStr = (department || '').toString().toUpperCase().trim();
    const secStr = section.toString().toUpperCase().trim();
    const fid = facultyId || 'FAC001';

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const strictDuration = 10;
    const expiresAt = new Date(Date.now() + strictDuration * 1000);

    try {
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

        // C. COUNT actual sessions from sessions table (source of truth - no increment needed)
        try {
            const { rows: countRows } = await pool.query(
                `SELECT COUNT(*) as cnt FROM sessions
                 WHERE TRIM(UPPER(course_id)) = TRIM(UPPER($1))
                   AND TRIM(UPPER(section)) = TRIM(UPPER($2))`,
                [courseId, secStr]
            );
            const sessionCount = parseInt(countRows[0]?.cnt || 0, 10);
            console.log(`[OTP] Session COUNT for ${courseId} section ${secStr} = ${sessionCount}`);

            const { rowCount: syncCount } = await pool.query(
                `UPDATE student_enrollment se
                 SET total_sessions = $1,
                     attendance_percentage = CASE WHEN $1 > 0 THEN (attended_sessions::numeric / $1::numeric) * 100 ELSE 0 END
                 FROM students s
                 WHERE se.student_id = s.student_id
                   AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($2))
                   AND TRIM(UPPER(s.year)) = TRIM(UPPER($3))
                   AND TRIM(UPPER(s.department)) = TRIM(UPPER($4))
                   AND TRIM(UPPER(s.section)) = TRIM(UPPER($5))`,
                [sessionCount, courseId, yearStr, deptStr, secStr]
            );
            console.log(`[OTP] SET total_sessions = ${sessionCount} for session ${sessionId} (${syncCount} rows updated)`);
        } catch (syncErr) {
            console.error('[OTP] Sync failed:', syncErr.message);
        }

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
    if (!courseId || !year || !section)
        return res.status(400).json({ success: false, error: 'Full Class details required' });

    const yearStr = year.toString().toUpperCase().trim();
    const deptStr = (department || '').toString().toUpperCase().trim();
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
    const { studentId, courseId, otp, deviceFingerprint } = req.body;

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

        // SECURITY: Prevent same device from marking attendance for multiple students in one session
        if (deviceFingerprint) {
            const { rows: deviceUsed } = await pool.query(
                `SELECT student_id FROM attendance_records WHERE session_id = $1 AND device_fingerprint = $2
                 UNION
                 SELECT student_id FROM attendance_logs WHERE session_id = $1 AND device_fingerprint = $2`,
                [sessionOtp.sessionId, deviceFingerprint]
            );

            if (deviceUsed.length > 0) {
                console.log(`[ATTENDANCE] ✗ PROXY ATTEMPT! Device already used by ${deviceUsed[0].student_id} in session ${sessionOtp.sessionId}`);

                // Log proxy attempt as fraud alert
                await logFraudAlert(pool, {
                    alertType: 'proxy_attempt',
                    studentId: studentId,
                    sessionId: sessionOtp.sessionId,
                    deviceFingerprint: deviceFingerprint,
                    severity: 'critical',
                    description: `PROXY ATTEMPT: Student ${studentId} tried to mark attendance using device already used by ${deviceUsed[0].student_id}`
                });

                return res.status(403).json({
                    success: false,
                    error: 'This device has already been used to mark attendance for this session. Each student must use their own device.'
                });
            }
        }

        // 2. Insert into attendance_records (Primary)
        await pool.query(
            `INSERT INTO attendance_records (student_id, session_id, course_id, device_fingerprint, status) 
             VALUES ($1, $2, $3, $4, 'present') 
             ON CONFLICT (student_id, session_id) DO NOTHING`,
            [studentId, sessionOtp.sessionId, courseId, deviceFingerprint || null]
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
        console.log('[SEED] Hardcoded seeding disabled. Please use separate migration scripts.');
        return res.json({ success: true, message: 'Hardcoded seeding disabled. Please use separate migration scripts.' });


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
                // Get the display name for this course_id (e.g., CS301 -> DBMS)
                // Also get the reverse (e.g., DBMS -> CS301) in case courseId is actually a display name
                const { rows: courseNameRows } = await pool.query(
                    `SELECT course_name FROM courses WHERE TRIM(UPPER(course_id)) = TRIM(UPPER($1)) LIMIT 1`,
                    [courseId]
                );
                const { rows: courseIdRows } = await pool.query(
                    `SELECT course_id FROM courses WHERE TRIM(UPPER(course_name)) = TRIM(UPPER($1)) LIMIT 1`,
                    [courseId]
                );
                const courseName = courseNameRows[0]?.course_name || courseId;
                const actualCourseId = courseIdRows[0]?.course_id || courseId;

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

                // 2. Identify current session count from source of truth
                // Match sessions by courseId, courseName, or actualCourseId
                const { rows: countRows } = await pool.query(
                    `SELECT COUNT(*) as cnt 
                     FROM sessions
                     WHERE (TRIM(UPPER(course_id)) = TRIM(UPPER($1)) 
                            OR TRIM(UPPER(course_id)) = TRIM(UPPER($3))
                            OR TRIM(UPPER(course_id)) = TRIM(UPPER($4))
                        )
                       AND TRIM(UPPER(section)) = TRIM(UPPER($2))`,
                    [courseId, sectionStr, courseName, actualCourseId]
                );

                const currentCount = parseInt(countRows[0].cnt || 0, 10);

                // 3. Synchronize anyone who has an incorrect count
                // Update enrollments matching courseId, courseName, or actualCourseId
                if (currentCount >= 0) {
                    await pool.query(
                        `UPDATE student_enrollment se
                         SET total_sessions = $1,
                             attendance_percentage = CASE WHEN $1 > 0 THEN (attended_sessions::numeric / $1::numeric) * 100 ELSE 0 END
                         FROM students s
                         WHERE se.student_id = s.student_id
                           AND (TRIM(UPPER(se.course_id)) = TRIM(UPPER($2)) 
                                OR TRIM(UPPER(se.course_id)) = TRIM(UPPER($6))
                                OR TRIM(UPPER(se.course_id)) = TRIM(UPPER($7)))
                           AND TRIM(UPPER(s.year)) = TRIM(UPPER($3)) 
                           AND TRIM(UPPER(s.department)) = TRIM(UPPER($4)) 
                           AND TRIM(UPPER(s.section)) = TRIM(UPPER($5))`,
                        [currentCount, courseId, yearStr, dept, sectionStr, courseName, actualCourseId]
                    );
                }

            } catch (syncErr) {
                console.log('[SYNC] Silent repair failed:', syncErr.message);
            }
        }
        // --- END SILENT SYNC ---

        // Fetch with robust matching - matches by course_id OR by course_name lookup (both directions)
        const query = courseId ? `
            SELECT 
                s.student_id as "rollNo",
                CONCAT(s.first_name, ' ', s.last_name) as name,
                COALESCE(MAX(se.attendance_percentage), 0) as percentage,
                COALESCE(MAX(se.total_sessions), 0) as total,
                COALESCE(MAX(se.attended_sessions), 0) as attended
            FROM students s
            LEFT JOIN student_enrollment se ON s.student_id = se.student_id 
                AND (
                    TRIM(UPPER(se.course_id)) = TRIM(UPPER($1))
                    OR TRIM(UPPER(se.course_id)) = (SELECT TRIM(UPPER(c.course_name)) FROM courses c WHERE TRIM(UPPER(c.course_id)) = TRIM(UPPER($1)) LIMIT 1)
                    OR TRIM(UPPER(se.course_id)) = (SELECT TRIM(UPPER(c.course_id)) FROM courses c WHERE TRIM(UPPER(c.course_name)) = TRIM(UPPER($1)) LIMIT 1)
                )
            WHERE TRIM(UPPER(s.year)) = TRIM(UPPER($2)) 
              AND TRIM(UPPER(s.department)) = TRIM(UPPER($3)) 
              AND TRIM(UPPER(s.section)) = TRIM(UPPER($4))
            GROUP BY s.student_id, s.first_name, s.last_name
            ORDER BY s.student_id ASC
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
            GROUP BY s.student_id, s.first_name, s.last_name
            ORDER BY s.student_id ASC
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

        return res.json({ success: true, subjects: [] });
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
                        const total = parseInt(row.tot || 0, 10);
                        const attend = parseInt(row.att || 0, 10);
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

            console.log('[REPAIR] Recalculating total_sessions from sessions table...');
            const { rows: groups } = await client.query(
                `SELECT s.course_id, s.section, COUNT(*) as actual_sessions
                 FROM sessions s
                 GROUP BY s.course_id, s.section`
            );

            for (const group of groups) {
                const { course_id, section, actual_sessions } = group;
                const totalS = parseInt(actual_sessions || 0, 10);

                // Update everyone in this course/section to the actual session count
                await client.query(
                    `UPDATE student_enrollment se
                     SET total_sessions = $1,
                         attendance_percentage = CASE WHEN $1 > 0 THEN (attended_sessions::numeric / $1::numeric) * 100 ELSE 0 END
                     FROM students s
                     WHERE se.student_id = s.student_id
                       AND TRIM(UPPER(se.course_id)) = TRIM(UPPER($2)) 
                       AND TRIM(UPPER(s.section)) = TRIM(UPPER($3))`,
                    [totalS, course_id, section]
                );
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
                        SET year = EXCLUDED.year,
                            section = EXCLUDED.section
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



// Removed redundant student seeding functions and timetable seeding logic.


// Redundant seeding functions for CSE II-A, II-D, II-F removed.



// Redundant seeding functions for CSE III-A, III-C, III-D removed.



// DB SEEDING logic has been moved to backend/src/migration_master.js to keep server.js clean.

// Startup initialization
if (!isVercel) {
    const log = (msg) => {
        const time = new Date().toISOString();
        console.log(`[${time}] ${msg}`);
    };

    log('=== SERVER STARTING ===');

    const PORT = process.env.PORT || 3001;
    app.listen(PORT, '0.0.0.0', () => {
        log(`🚀 Server running on port ${PORT}`);
    });

    // Initialize database in background
    initializeDatabase()
        .then(() => {
            log('✅ Database schemas initialized');
            // runCsvImport() removed from server.js - use separate scripts for imports
        })
        .catch(err => {
            log(`⚠️  Database initialization error: ${err.message}`);
        });

    process.on('uncaughtException', (err) => {
        log(`UNCAUGHT EXCEPTION: ${err.message}`);
        console.error(err);
        process.exit(1);
    });
}

module.exports = app;
module.exports.validateTripleLockSecurity = validateTripleLockSecurity;
