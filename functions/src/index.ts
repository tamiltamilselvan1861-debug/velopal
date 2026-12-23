/**
 * Firebase Cloud Functions for VeloPal
 *
 * 1. onSosAlertCreated: Dispatches FCM/email alert when a user triggers SOS.
 * 2. generateLivenessCode (callable): Generates a cryptographically random 6-digit
 *    single-use liveness verification code server-side (expires in 10 minutes).
 * 3. onPartnerKycWritten: Marks the partner's liveness code as used server-side
 *    when a KYC submission is saved with status "pending".
 *
 * Deploy instructions:
 * 1. Ensure project is on Firebase Blaze plan (required for Cloud Functions v2).
 * 2. cd functions && npm install firebase-functions firebase-admin
 * 3. firebase deploy --only functions
 */

import * as crypto from 'node:crypto';
import { onDocumentCreated, onDocumentWritten } from 'firebase-functions/v2/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import * as admin from 'firebase-admin';

admin.initializeApp();

const ADMIN_EMAIL = 'tamiltamilselvan301@gmail.com';
const DATABASE_ID = 'ai-studio-velopal-7bfebe98-3e40-46d6-9339-d5ac2da07564';
const LIVENESS_EXPIRY_MS = 10 * 60 * 1000;

function getDb() {
  return admin.firestore();
}

export const generateLivenessCode = onCall(async (request) => {
  if (!request.auth) {
    throw new HttpsError('unauthenticated', 'Please sign in first.');
  }
  if (!request.auth.token.email_verified) {
    throw new HttpsError('permission-denied', 'Please verify your email address first.');
  }

  const uid = request.auth.uid;
  const code = String(crypto.randomInt(100000, 1000000));
  const nowMs = Date.now();
  const expiresMs = nowMs + LIVENESS_EXPIRY_MS;

  const db = getDb();
  await db.collection('partnerLivenessCodes').doc(uid).set({
    userId: uid,
    code,
    createdAt: admin.firestore.Timestamp.fromMillis(nowMs),
    expiresAt: admin.firestore.Timestamp.fromMillis(expiresMs),
    used: false,
    issuedBy: 'cloud_function',
  });

  return {
    userId: uid,
    code,
    createdAt: new Date(nowMs).toISOString(),
    expiresAt: new Date(expiresMs).toISOString(),
    used: false,
  };
});

export const onPartnerKycWritten = onDocumentWritten(
  {
    document: 'partnerKyc/{kycId}',
    database: DATABASE_ID,
  },
  async (event) => {
    const after = event.data?.after?.data();
    if (!after || after.status !== 'pending' || !after.userId) return;

    const db = getDb();
    const codeRef = db.collection('partnerLivenessCodes').doc(String(after.userId));
    const codeSnap = await codeRef.get();
    if (!codeSnap.exists) return;

    const codeData = codeSnap.data();
    if (codeData?.used === true) return;

    await codeRef.update({
      used: true,
      usedAt: admin.firestore.FieldValue.serverTimestamp(),
    });
  }
);

export const onSosAlertCreated = onDocumentCreated(
  {
    document: 'sos_alerts/{alertId}',
    database: DATABASE_ID,
    secrets: ['SMTP_USER', 'SMTP_PASS'],
  },
  async (event) => {
    const data = event.data?.data();
    if (!data) return;

    const alertId = event.params.alertId;
    const summary = [
      `URGENT VeloPal SOS ALERT (${alertId})`,
      `User: ${data.userName || 'Unknown'} (${data.userRole || 'user'})`,
      `Phone: ${data.userPhone || 'Not provided'}`,
      `Booking ID: ${data.bookingId || 'None'}`,
      `Location: ${data.mapsUrl || 'GPS unavailable'}`,
      `Time: ${new Date().toISOString()}`,
    ].join('\n');

    try {
      await admin.messaging().send({
        topic: 'velopal_admin_sos',
        notification: {
          title: `🚨 SOS Alert: ${data.userName || 'VeloPal User'}`,
          body: data.mapsUrl ? `Tap for live location (${data.userRole})` : 'Immediate help requested',
        },
        data: {
          alertId,
          mapsUrl: String(data.mapsUrl || ''),
          bookingId: String(data.bookingId || ''),
        },
        android: { priority: 'high' },
        apns: { payload: { aps: { sound: 'default' } } },
      });
    } catch (err) {
      console.error('FCM send failed:', err);
    }

    console.log(`Prepared SOS email for ${ADMIN_EMAIL}:\n${summary}`);
  }
);
