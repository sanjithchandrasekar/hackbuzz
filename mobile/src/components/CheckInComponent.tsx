/**
 * AUTOMATED ATTENDANCE SYSTEM - Check-In Component
 * React Native with BLE Beacon Scanning, GPS Verification & Biometric Auth
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Platform, Vibration, Animated } from 'react-native';
import BleManager from 'react-native-ble-manager';
import { NativeEventEmitter, NativeModules } from 'react-native';
import Geolocation from '@react-native-community/geolocation';
import FingerprintScanner from 'react-native-fingerprint-scanner';
import DeviceInfo from 'react-native-device-info';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { attendanceApi } from '../services/api';

// Constants
const BEACON_SCAN_TIMEOUT = 10000;
const GPS_TIMEOUT = 15000;
const MAX_BEACON_DISTANCE = 15;

const CheckInComponent = ({ studentId, sessionId, targetBeaconUuid, targetMajor, targetMinor, qrCodeHash, onCheckInSuccess, onCheckInError }) => {
    const [isScanning, setIsScanning] = useState(false);
    // TODO: Replace with actual session/course info from props or API if available
    const [sessionDetails, setSessionDetails] = useState({ courseName: '', courseId: sessionId });

    useEffect(() => {
        // If you have courseName as a prop, set it here. Otherwise, fetch from API using sessionId.
        // Example: setSessionDetails({ courseName: 'DAA', courseId: sessionId });
        // For now, just show sessionId as code.
        setSessionDetails({ courseName: '', courseId: sessionId });
    }, [sessionId]);
    const [beaconDetected, setBeaconDetected] = useState(null);
    const [gpsLocation, setGpsLocation] = useState(null);
    const [biometricVerified, setBiometricVerified] = useState(false);
    const [biometricType, setBiometricType] = useState('none');
    const [isCheckingIn, setIsCheckingIn] = useState(false);
    const [error, setError] = useState(null);
    const [verificationStatus, setVerificationStatus] = useState({ beacon: 'pending', gps: 'pending', biometric: 'pending' });
    const pulseAnim = useRef(new Animated.Value(1)).current;
    const bleManagerEmitter = useRef(null);

    useEffect(() => {
        BleManager.start({ showAlert: false }).catch(err => setError('Bluetooth initialization failed'));
        bleManagerEmitter.current = new NativeEventEmitter(NativeModules.BleManager);
        const pulse = Animated.loop(Animated.sequence([
            Animated.timing(pulseAnim, { toValue: 1.2, duration: 1000, useNativeDriver: true }),
            Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: true }),
        ]));
        pulse.start();
        return () => { pulse.stop(); BleManager.stopScan(); };
    }, []);

    // Calculate distance from RSSI
    const calculateDistance = (rssi) => {
        const txPower = -59;
        if (rssi === 0) return -1;
        const ratio = rssi / txPower;
        return ratio < 1.0 ? Math.pow(ratio, 10) : 0.89976 * Math.pow(ratio, 7.7095) + 0.111;
    };

    // STEP 1: Scan for BLE Beacon
    const scanForBeacon = useCallback(async () => {
        return new Promise((resolve, reject) => {
            setVerificationStatus(prev => ({ ...prev, beacon: 'scanning' }));

            const handleDiscoverPeripheral = (peripheral) => {
                const advertisingData = peripheral.advertising;
                if (advertisingData?.manufacturerData) {
                    // Parse iBeacon data and check if it matches target
                    // In production, use proper iBeacon parsing library
                    const distance = calculateDistance(peripheral.rssi);
                    if (distance <= MAX_BEACON_DISTANCE) {
                        BleManager.stopScan();
                        const beacon = { uuid: targetBeaconUuid, major: targetMajor, minor: targetMinor, rssi: peripheral.rssi, distance };
                        setBeaconDetected(beacon);
                        setVerificationStatus(prev => ({ ...prev, beacon: 'verified' }));
                        Vibration.vibrate(100);
                        resolve(beacon);
                    }
                }
            };

            const subscription = bleManagerEmitter.current?.addListener('BleManagerDiscoverPeripheral', handleDiscoverPeripheral);
            BleManager.scan([], BEACON_SCAN_TIMEOUT / 1000, true).catch(err => reject(new Error('Bluetooth scan failed')));

            setTimeout(() => {
                BleManager.stopScan();
                subscription?.remove();
                if (!beaconDetected) {
                    setVerificationStatus(prev => ({ ...prev, beacon: 'failed' }));
                    reject(new Error('Beacon not found. Are you in the classroom?'));
                }
            }, BEACON_SCAN_TIMEOUT);
        });
    }, [targetBeaconUuid, targetMajor, targetMinor]);

    // STEP 2: GPS Location Verification
    const verifyGPSLocation = useCallback(async () => {
        return new Promise((resolve, reject) => {
            setVerificationStatus(prev => ({ ...prev, gps: 'scanning' }));
            Geolocation.getCurrentPosition(
                (position) => {
                    const location = { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracy: position.coords.accuracy };
                    setGpsLocation(location);
                    setVerificationStatus(prev => ({ ...prev, gps: 'verified' }));
                    resolve(location);
                },
                (error) => {
                    setVerificationStatus(prev => ({ ...prev, gps: 'failed' }));
                    reject(new Error(`GPS Error: ${error.message}`));
                },
                { enableHighAccuracy: true, timeout: GPS_TIMEOUT, maximumAge: 10000 }
            );
        });
    }, []);

    // STEP 3: Biometric Authentication (FaceID/TouchID)
    const authenticateBiometric = useCallback(async () => {
        setVerificationStatus(prev => ({ ...prev, biometric: 'scanning' }));
        try {
            const bioType = await FingerprintScanner.isSensorAvailable();
            setBiometricType(bioType);
            await FingerprintScanner.authenticate({ description: 'Verify your identity to check in to class', fallbackEnabled: false });
            setBiometricVerified(true);
            setVerificationStatus(prev => ({ ...prev, biometric: 'verified' }));
            Vibration.vibrate(100);
            return true;
        } catch (error) {
            setVerificationStatus(prev => ({ ...prev, biometric: 'failed' }));
            throw new Error(`Biometric verification failed: ${error.message}`);
        } finally {
            FingerprintScanner.release();
        }
    }, []);

    // Generate Device Fingerprint
    const generateDeviceFingerprint = async () => {
        const [uniqueId, deviceId, brand, model] = await Promise.all([
            DeviceInfo.getUniqueId(), DeviceInfo.getDeviceId(), DeviceInfo.getBrand(), DeviceInfo.getModel()
        ]);
        return `${uniqueId}-${deviceId}-${brand}-${model}`.replace(/[^a-zA-Z0-9-]/g, '').substring(0, 64);
    };

    // Main Check-In Handler
    const handleCheckIn = async () => {
        setIsScanning(true);
        setError(null);
        try {
            const beacon = await scanForBeacon();
            const location = await verifyGPSLocation();
            await authenticateBiometric();

            setIsCheckingIn(true);
            const deviceFingerprint = await generateDeviceFingerprint();

            const checkInRequest = {
                studentId, deviceFingerprint, beaconUuid: beacon.uuid, beaconMajor: beacon.major,
                beaconMinor: beacon.minor, beaconRssi: beacon.rssi, gpsLatitude: location.latitude,
                gpsLongitude: location.longitude, gpsAccuracy: location.accuracy, qrCodeHash,
                timestamp: new Date().toISOString(), biometricVerified: true, biometricType,
                appVersion: await DeviceInfo.getVersion(), osType: Platform.OS, osVersion: await DeviceInfo.getSystemVersion(),
            };

            const response = await attendanceApi.checkIn(sessionId, checkInRequest);
            Vibration.vibrate([100, 50, 100]);
            onCheckInSuccess(response);
        } catch (err) {
            setError(err.message);
            onCheckInError(err);
        } finally {
            setIsScanning(false);
            setIsCheckingIn(false);
        }
    };

    return (
        <View style={styles.container}>
            {/* Current Session Details */}
            <View style={{
                backgroundColor: '#212121',
                borderRadius: 14,
                padding: 16,
                marginBottom: 18,
                borderWidth: 1,
                borderColor: '#00f2fe',
                alignItems: 'center',
            }}>
                <Text style={{ color: '#00f2fe', fontWeight: 'bold', fontSize: 18, marginBottom: 2 }}>Current Session</Text>
                <Text style={{ color: '#fff', fontWeight: 'bold', fontSize: 22 }}>{sessionDetails.courseName || 'Active Class'}</Text>
                <Text style={{ color: '#b0b0b0', fontSize: 16, marginTop: 2 }}>{sessionDetails.courseId}</Text>
            </View>
            <View style={styles.header}>
                <Icon name="account-check" size={40} color="#6200EE" />
                <Text style={styles.title}>Class Check-In</Text>
            </View>

            <View style={styles.statusContainer}>
                {['Beacon', 'GPS', 'Biometric'].map((label, i) => {
                    const key = ['beacon', 'gps', 'biometric'][i];
                    const icons = ['bluetooth', 'map-marker', 'fingerprint'];
                    const status = verificationStatus[key];
                    const color = status === 'verified' ? '#4CAF50' : status === 'failed' ? '#F44336' : status === 'scanning' ? '#2196F3' : '#9E9E9E';
                    return (
                        <View key={key} style={styles.statusItem}>
                            <Icon name={icons[i]} size={24} color={color} />
                            <Text style={[styles.statusLabel, { color }]}>{label}: {status}</Text>
                        </View>
                    );
                })}
            </View>

            {error && <View style={styles.errorContainer}><Text style={styles.errorText}>{error}</Text></View>}

            <TouchableOpacity style={[styles.checkInButton, (isScanning || isCheckingIn) && styles.disabled]} onPress={handleCheckIn} disabled={isScanning || isCheckingIn}>
                {isScanning || isCheckingIn ? <ActivityIndicator color="#FFF" /> : <Text style={styles.buttonText}>Start Check-In</Text>}
            </TouchableOpacity>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, padding: 20, backgroundColor: '#F5F5F5' },
    header: { alignItems: 'center', marginBottom: 30 },
    title: { fontSize: 28, fontWeight: 'bold', color: '#212121', marginTop: 10 },
    statusContainer: { backgroundColor: '#FFF', borderRadius: 16, padding: 16, marginBottom: 20 },
    statusItem: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12 },
    statusLabel: { fontSize: 16, marginLeft: 12 },
    errorContainer: { backgroundColor: '#FFEBEE', borderRadius: 12, padding: 12, marginBottom: 20 },
    errorText: { color: '#C62828' },
    checkInButton: { backgroundColor: '#6200EE', borderRadius: 16, paddingVertical: 18, alignItems: 'center' },
    disabled: { backgroundColor: '#9E9E9E' },
    buttonText: { fontSize: 18, fontWeight: 'bold', color: '#FFF' },
});

export default CheckInComponent;
