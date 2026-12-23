import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AUTHORIZED_ADMIN_EMAIL,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
  buildEmergencyLinks,
  buildUpiDeepLink,
  calculateBookingPricing,
  calculatePartnerStats,
  computeCompanionRating,
  filterCompanions,
  formatLivenessCode,
  generateCryptoLivenessCode,
  getCameraErrorMessage,
  getEffectivePartnerStatus,
  getProfileMenuConfig,
  getTopRatedInCity,
  isAllowedBookingTransition,
  isLivenessChecklistComplete,
  isLivenessCodeExpired,
  isStrictGoogleAdmin,
  pickSupportedVideoMimeType,
  resolveProfileSubPageAccess,
  sanitizeChatMessage,
  validateHourlyRateLimits,
  validatePaymentSubmission,
  validatePincode,
  validatePublicMeetingPlace,
  validateUpiId,
  validateUploadFile,
  validateUtrNumber,
  wasVideoUploadedAfterExpiry,
  validatePayoutUpiId,
  maskUpiId,
  appendUpiHistory,
  canChangePayoutUpi,
  getTrackingWindowState,
  haversineDistanceMeters,
  shouldSendTrackingUpdate,
  isLocationStale,
  isFarFromVenueAlert,
  generateTripShareToken,
  getCompanionAvatarUrl,
  formatNotificationBadgeCount,
  getNotificationDateBucket,
  groupNotificationsByDate,
  resolveNotificationTarget,
  normalizePersonName,
  evaluateUpiNameMatch,
  resolveUpiApprovalState,
  isAdminOnline,
  isSosLocationStale,
  formatTimeSinceLabel,
  appendSosTrailPoint,
  getPermissionErrorDetail,
  shouldSkipPermissionPreCheck,
  shouldShowFirstLoginPermissionsCard,
  FIRESTORE_VIDEO_CHUNK_BYTES,
  FIRESTORE_VIDEO_SINGLE_DOC_LIMIT,
  SELFIE_VIDEO_UPLOAD_ERROR_MSG,
  arrayBufferToBase64,
  base64ToUint8Array,
  buildFirestoreVideoRef,
  computeVideoRetentionExpiryMs,
  isVideoRetentionExpired,
  parseFirestoreVideoRef,
  reassembleBase64Chunks,
  splitBase64IntoChunks,
  KYC_IMAGE_MAX_BYTES,
  KYC_IMAGE_MAX_DIMENSION,
  KYC_IMAGE_QUALITY_STEPS,
  buildFirestoreVerificationFileRef,
  computeScaledImageDimensions,
  parseFirestoreVerificationFileRef,
} from './velopalLogic.ts';
import { TN_DISTRICTS, getCitiesForDistrict } from '../config/appConfig.ts';
import type { Booking, CompanionProfile, PayoutRequest, Review } from '../types/velopal.ts';

test('isStrictGoogleAdmin allows ONLY verified Google account tamiltamilselvan301@gmail.com', () => {
  assert.equal(
    isStrictGoogleAdmin({
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: true,
      providerIds: ['google.com'],
    }),
    true
  );
  assert.equal(
    isStrictGoogleAdmin({
      email: 'other@gmail.com',
      emailVerified: true,
      providerIds: ['google.com'],
    }),
    false
  );
  assert.equal(
    isStrictGoogleAdmin({
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: true,
      providerIds: ['password'],
    }),
    false
  );
  assert.equal(
    isStrictGoogleAdmin({
      email: AUTHORIZED_ADMIN_EMAIL,
      emailVerified: false,
      providerIds: ['google.com'],
    }),
    false
  );
});

test('calculateBookingPricing enforces 15% commission and 85% companion payout', () => {
  const result = calculateBookingPricing(800, 2, 0.15);
  assert.equal(result.totalAmount, 1600);
  assert.equal(result.commissionAmount, 240);
  assert.equal(result.companionPayout, 1360);
});

test('buildUpiDeepLink generates standard INR UPI URI with booking reference', () => {
  const link = buildUpiDeepLink({
    upiId: 'velopal@okicici',
    amount: 1400,
    bookingId: 'bk_1001',
  });
  assert.ok(link.startsWith('upi://pay?'));
  assert.ok(link.includes('pa=velopal%40okicici'));
  assert.ok(link.includes('pn=VeloPal'));
  assert.ok(link.includes('am=1400.00'));
  assert.ok(link.includes('cu=INR'));
  assert.ok(link.includes('tn=bk_1001'));
});

test('validateUtrNumber strictly enforces 12 digits and validatePaymentSubmission blocks duplicates', () => {
  assert.equal(validateUtrNumber('435519820412').valid, true);
  assert.equal(validateUtrNumber('12345').valid, false);
  assert.equal(validateUtrNumber('43551982041A').valid, false);

  assert.equal(validatePaymentSubmission('', false, []).valid, false);
  assert.equal(validatePaymentSubmission('', true, []).valid, true);
  assert.equal(validatePaymentSubmission('435519820412', false, []).valid, true);
  assert.equal(validatePaymentSubmission('435519820412', true, ['435519820412']).valid, false);
});

test('validateUpiId, validatePincode, validateUploadFile enforce bounds', () => {
  assert.equal(validateUpiId('admin@okicici').valid, true);
  assert.equal(validateUpiId('not-a-upi').valid, false);

  assert.equal(validatePincode('600004').valid, true);
  assert.equal(validatePincode('6000').valid, false);

  assert.equal(validateUploadFile({ type: 'image/jpeg', size: 1024 }, 'image').valid, true);
  assert.equal(validateUploadFile({ type: 'image/jpeg', size: MAX_IMAGE_BYTES + 1 }, 'image').valid, false);
  assert.equal(validateUploadFile({ type: 'application/pdf', size: 1024 }, 'image').valid, false);

  assert.equal(validateUploadFile({ type: 'video/webm', size: 1024 * 1024 }, 'video').valid, true);
  assert.equal(validateUploadFile({ type: 'video/webm', size: MAX_VIDEO_BYTES + 1 }, 'video').valid, false);
});

test('buildEmergencyLinks produces WhatsApp and SMS links with live location', () => {
  const links = buildEmergencyLinks({
    contactPhone: '+91 98765 43210',
    userName: 'Karthik',
    mapsUrl: 'https://maps.google.com/?q=13.08,80.27',
    bookingId: 'bk_42',
  });
  assert.ok(links.whatsappUrl.startsWith('https://wa.me/919876543210?text='));
  assert.ok(links.smsUrl.startsWith('sms:+919876543210?body='));
  assert.ok(links.message.includes('bk_42'));
  assert.ok(links.message.includes('maps.google.com'));
});

test('validatePublicMeetingPlace rejects private venues and allows public places', () => {
  assert.equal(validatePublicMeetingPlace('My apartment near Anna Nagar').valid, false);
  assert.equal(validatePublicMeetingPlace('Amethyst Café, Royapettah').valid, true);
});

test('validateHourlyRateLimits enforces admin min and max boundaries', () => {
  assert.equal(validateHourlyRateLimits(250, 300, 5000).valid, false);
  assert.equal(validateHourlyRateLimits(6000, 300, 5000).valid, false);
  assert.equal(validateHourlyRateLimits(750, 300, 5000).valid, true);
});

test('sanitizeChatMessage hides phone numbers and censors banned terms', () => {
  const out = sanitizeChatMessage('Call me at 9876543210 or send whatsapp for romantic coffee');
  assert.equal(out.wasFiltered, true);
  assert.ok(out.text.includes('[phone hidden]'));
  assert.ok(!out.text.includes('9876543210'));
  assert.ok(out.text.includes('***'));
});

test('filterCompanions requires approved AND isAvailable AND exact city match', () => {
  const sample: CompanionProfile[] = [
    {
      id: '1',
      ownerId: 'u1',
      name: 'Verified Partner A',
      city: 'Chennai',
      district: 'Chennai',
      area: 'Adyar',
      tagline: 'Coffee chats',
      bio: 'Friendly walks',
      hourlyRate: 600,
      languages: ['Tamil', 'English'],
      interests: ['Books'],
      activities: ['Coffee & Chat'],
      availabilityDays: ['Sat'],
      isAvailable: true,
      avatarGradient: 'from-violet-500 to-cyan-400',
      rating: 4.9,
      reviewCount: 4,
      totalBookings: 5,
      verified: true,
      approvalStatus: 'approved',
      responseTime: 'Fast',
    },
    {
      id: '2',
      ownerId: 'u2',
      name: 'Paused Partner B',
      city: 'Chennai',
      district: 'Chennai',
      area: 'Velachery',
      tagline: 'Paused',
      bio: 'Unavailable',
      hourlyRate: 500,
      languages: ['Tamil'],
      interests: ['Music'],
      activities: ['Coffee & Chat'],
      availabilityDays: ['Sat'],
      isAvailable: false,
      avatarGradient: 'from-violet-500 to-cyan-400',
      rating: 5,
      reviewCount: 1,
      totalBookings: 1,
      verified: true,
      approvalStatus: 'approved',
      responseTime: 'Fast',
    },
  ];
  const res = filterCompanions(sample, {
    query: '',
    city: 'Chennai',
    activity: 'All',
    maxPrice: 2000,
    minRating: 0,
    availabilityDay: 'All',
    verifiedOnly: false,
  });
  assert.equal(res.length, 1);
  assert.equal(res[0].id, '1');
});

test('calculatePartnerStats computes zero fresh state and accurate balances from real bookings', () => {
  assert.equal(calculatePartnerStats('new_uid', [], [], []).totalEarnings, 0);
  const bookings: Booking[] = [
    {
      id: 'b1',
      customerId: 'c1',
      customerName: 'C1',
      companionId: 'comp_p1',
      companionOwnerId: 'p1',
      companionName: 'Partner 1',
      companionCity: 'Madurai',
      companionDistrict: 'Madurai',
      activity: 'Coffee & Chat',
      date: '2026-12-10',
      timeSlot: '16:00',
      durationHours: 2,
      meetingPlace: 'Eco Park, KK Nagar',
      hourlyRate: 500,
      totalAmount: 1000,
      commissionAmount: 150,
      companionPayout: 850,
      status: 'completed',
      paymentProvider: 'upi_manual',
      paymentStatus: 'confirmed',
      platonicConfirmed: true,
      createdAt: '2026-12-10T10:00:00.000Z',
      updatedAt: '2026-12-10T12:00:00.000Z',
    },
  ];
  const payouts: PayoutRequest[] = [
    {
      id: 'pay1',
      companionOwnerId: 'p1',
      companionName: 'Partner 1',
      upiId: 'p1@okaxis',
      amount: 300,
      status: 'requested',
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
    },
  ];
  const reviews: Review[] = [
    {
      id: 'r1',
      bookingId: 'b1',
      authorId: 'c1',
      authorName: 'C1',
      targetUserId: 'p1',
      companionId: 'comp_p1',
      rating: 5,
      comment: 'Great!',
      direction: 'customer_to_companion',
      createdAt: '2026-12-10T13:00:00.000Z',
    },
  ];
  const stats = calculatePartnerStats('p1', bookings, payouts, reviews);
  assert.equal(stats.totalBookings, 1);
  assert.equal(stats.completedBookings, 1);
  assert.equal(stats.totalEarnings, 850);
  assert.equal(stats.pendingPayout, 300);
  assert.equal(stats.availableBalance, 550);
  assert.equal(stats.averageRating, 5);
  assert.equal(stats.reviewCount, 1);
});

test('isAllowedBookingTransition and computeCompanionRating stay accurate', () => {
  assert.equal(isAllowedBookingTransition('pending', 'accepted', 'companion'), true);
  assert.equal(isAllowedBookingTransition('completed', 'cancelled', 'customer'), false);
  assert.deepEqual(computeCompanionRating([]), { rating: 0, count: 0 });
});

test('getProfileMenuConfig enforces exact Customer Mode and Partner Mode approval-gated items', () => {
  const customerItems = getProfileMenuConfig('customer', 'approved').map((i) => i.id);
  assert.deepEqual(customerItems, ['my_bookings', 'terms', 'emergency_contact', 'become_partner']);

  const notSubmitted = getProfileMenuConfig('companion', 'not_submitted');
  assert.deepEqual(
    notSubmitted.map((i) => i.id),
    ['id_verification', 'terms', 'emergency_contact']
  );

  const pending = getProfileMenuConfig('companion', 'pending');
  assert.equal(pending.find((i) => i.id === 'partner_dashboard')?.locked, true);
  assert.equal(pending.find((i) => i.id === 'wallet')?.locked, true);
  assert.equal(pending.find((i) => i.id === 'edit_listing')?.locked, true);
  assert.equal(pending.find((i) => i.id === 'id_verification')?.locked, false);

  const rejected = getProfileMenuConfig('companion', 'rejected');
  assert.equal(rejected.find((i) => i.id === 'edit_listing')?.locked, true);

  const approved = getProfileMenuConfig('companion', 'approved');
  assert.equal(approved.every((i) => !i.locked), true);
  assert.deepEqual(
    approved.map((i) => i.id),
    ['partner_dashboard', 'wallet', 'edit_listing', 'id_verification', 'terms', 'emergency_contact']
  );
});

test('resolveProfileSubPageAccess blocks partner pages in Customer Mode and when not approved', () => {
  assert.equal(resolveProfileSubPageAccess('wallet', 'customer', 'approved').allowed, false);
  assert.equal(resolveProfileSubPageAccess('edit_listing', 'companion', 'pending').allowed, false);
  assert.equal(resolveProfileSubPageAccess('edit_listing', 'companion', 'rejected').allowed, false);
  assert.equal(resolveProfileSubPageAccess('edit_listing', 'companion', 'not_submitted').allowed, false);
  assert.equal(resolveProfileSubPageAccess('edit_listing', 'companion', 'approved').allowed, true);
  assert.equal(resolveProfileSubPageAccess('id_verification', 'companion', 'not_submitted').allowed, true);
  assert.equal(getEffectivePartnerStatus(undefined, 'pending'), 'pending');
  assert.equal(getEffectivePartnerStatus('not_submitted', 'pending'), 'pending');
  assert.equal(getEffectivePartnerStatus('rejected', 'pending'), 'pending');
  assert.equal(getEffectivePartnerStatus('rejected', 'rejected'), 'rejected');
  assert.equal(getEffectivePartnerStatus('approved', 'pending'), 'approved');
});

test('getTopRatedInCity returns only approved, available, unblocked partners in selected city sorted by rating', () => {
  const mk = (id: string, city: string, rating: number, approved = true, avail = true): CompanionProfile => ({
    id,
    ownerId: `u_${id}`,
    name: `P${id}`,
    city,
    district: city,
    area: 'Center',
    tagline: '',
    bio: '',
    hourlyRate: 500,
    languages: ['Tamil'],
    interests: [],
    activities: ['Coffee & Chat'],
    availabilityDays: ['Sat'],
    isAvailable: avail,
    avatarGradient: '',
    rating,
    reviewCount: rating > 0 ? 2 : 0,
    totalBookings: 1,
    verified: approved,
    approvalStatus: approved ? 'approved' : 'pending',
    responseTime: 'Fast',
  });
  const list = [
    mk('1', 'Chennai', 4.5),
    mk('2', 'Chennai', 5.0),
    mk('3', 'Chennai', 4.9, false, true),
    mk('4', 'Chennai', 4.8, true, false),
    mk('5', 'Madurai', 5.0),
    mk('6', 'Chennai', 4.7),
  ];
  const top = getTopRatedInCity(list, 'Chennai', ['u_6'], 5);
  assert.deepEqual(
    top.map((c) => c.id),
    ['2', '1']
  );
  assert.equal(getTopRatedInCity(list, 'Salem', [], 5).length, 0);
});

test('liveness code helpers format digits, detect expiry, detect late uploads, and gate checklist', () => {
  assert.equal(formatLivenessCode('482917'), '4 8 2 9 1 7');
  assert.equal(isLivenessCodeExpired('2026-12-20T10:00:00.000Z', Date.parse('2026-12-20T09:55:00.000Z')), false);
  assert.equal(isLivenessCodeExpired('2026-12-20T10:00:00.000Z', Date.parse('2026-12-20T10:00:01.000Z')), true);
  assert.equal(
    wasVideoUploadedAfterExpiry('2026-12-20T10:12:00.000Z', '2026-12-20T10:10:00.000Z'),
    true
  );
  assert.equal(
    wasVideoUploadedAfterExpiry('2026-12-20T10:08:00.000Z', '2026-12-20T10:10:00.000Z'),
    false
  );
  assert.equal(
    isLivenessChecklistComplete({
      faceMatchesId: true,
      saidCorrectNumber: true,
      nameMatchesId: true,
      addressProofClear: false,
    }),
    false
  );
  assert.equal(
    isLivenessChecklistComplete({
      faceMatchesId: true,
      saidCorrectNumber: true,
      nameMatchesId: true,
      addressProofClear: true,
    }),
    true
  );
});

test('generateCryptoLivenessCode uses crypto random source with rejection sampling and always returns 6 digits', () => {
  for (let i = 0; i < 20; i += 1) {
    const code = generateCryptoLivenessCode();
    assert.match(code, /^\d{6}$/);
    const n = Number(code);
    assert.ok(n >= 100000 && n <= 999999);
  }
  // Verify rejection sampling skips values >= maxUnbiased (4294800000)
  const seq = [0xffffffff, 123456];
  let idx = 0;
  const mocked = generateCryptoLivenessCode((arr) => {
    arr[0] = seq[idx++];
    return arr;
  });
  assert.equal(idx, 2);
  assert.equal(mocked, '223456');
});

test('pickSupportedVideoMimeType follows exact preference order and getCameraErrorMessage gives clear steps', () => {
  assert.equal(
    pickSupportedVideoMimeType((m) => m === 'video/webm;codecs=vp8,opus' || m === 'video/mp4'),
    'video/webm;codecs=vp8,opus'
  );
  assert.equal(
    pickSupportedVideoMimeType((m) => m === 'video/webm' || m === 'video/mp4'),
    'video/webm'
  );
  assert.equal(
    pickSupportedVideoMimeType((m) => m === 'video/mp4'),
    'video/mp4'
  );
  assert.equal(
    pickSupportedVideoMimeType(() => false),
    undefined
  );

  const denied = getCameraErrorMessage({ name: 'NotAllowedError' });
  assert.ok(denied.includes('Allow camera and microphone for this site in your browser settings, then tap Try again'));
  const notFound = getCameraErrorMessage({ name: 'NotFoundError' });
  assert.ok(notFound.includes('Allow camera and microphone for this site in your browser settings, then tap Try again'));
  const secErr = getCameraErrorMessage({ name: 'SecurityError' });
  assert.ok(secErr.includes('HTTPS'));
});

test('payout UPI validation, masking, history capping, and 24-hour withdrawal lock work accurately', () => {
  assert.equal(validatePayoutUpiId('  Arun.Raj@OKAXIS ').valid, true);
  assert.equal(validatePayoutUpiId('  Arun.Raj@OKAXIS ').normalized, 'arun.raj@okaxis');
  assert.equal(validatePayoutUpiId('9876543210@ybl').valid, true);
  assert.equal(validatePayoutUpiId('invalid-upi').valid, false);
  assert.equal(validatePayoutUpiId('ab@x').valid, false);

  assert.equal(maskUpiId('arun.raj@okaxis'), 'aru****@okaxis');
  assert.equal(maskUpiId('ab@okicici'), 'a***@okicici');

  let history = appendUpiHistory([], '', 'first@ybl', '2026-12-20T10:00:00Z');
  for (let i = 1; i <= 6; i += 1) {
    history = appendUpiHistory(history, `u${i - 1}@ybl`, `u${i}@ybl`, `2026-12-20T10:0${i}:00Z`);
  }
  assert.equal(history.length, 5);
  assert.equal(history[0].newValue, 'u6@ybl');

  const nowMs = Date.parse('2026-12-20T12:00:00Z');
  const recentPendingLock = canChangePayoutUpi(
    [{ companionOwnerId: 'u1', status: 'requested', createdAt: '2026-12-20T06:00:00Z' }],
    'u1',
    nowMs
  );
  assert.equal(recentPendingLock.allowed, false);

  const oldPendingAllowed = canChangePayoutUpi(
    [{ companionOwnerId: 'u1', status: 'requested', createdAt: '2026-12-18T06:00:00Z' }],
    'u1',
    nowMs
  );
  assert.equal(oldPendingAllowed.allowed, true);
});

test('live tracking enforces 30m pre/post window, haversine distance, throttling, stale timeout, and trip tokens', () => {
  const bk = {
    status: 'confirmed' as const,
    date: '2026-12-20',
    timeSlot: '04:00 PM',
    durationHours: 2,
    trackingStatus: 'idle' as const,
  };
  // Use local date construction to match parseBookingStartMs local time semantics
  const meetStart = new Date(2026, 11, 20, 16, 0, 0, 0).getTime();
  assert.equal(getTrackingWindowState(bk, meetStart - 45 * 60 * 1000).phase, 'too_early');
  assert.equal(getTrackingWindowState(bk, meetStart - 20 * 60 * 1000).allowed, true);
  assert.equal(getTrackingWindowState(bk, meetStart + 2 * 60 * 60 * 1000 + 20 * 60 * 1000).allowed, true);
  assert.equal(getTrackingWindowState(bk, meetStart + 2 * 60 * 60 * 1000 + 35 * 60 * 1000).phase, 'ended');
  assert.equal(getTrackingWindowState({ ...bk, trackingStatus: 'finished' }, meetStart).phase, 'ended');
  assert.equal(getTrackingWindowState({ ...bk, status: 'pending' }, meetStart).phase, 'unavailable');

  // Chennai Marina Beach -> Anna Nagar ~7-9 km
  const dist = haversineDistanceMeters(13.05, 80.2824, 13.085, 80.2101);
  assert.ok(dist > 7000 && dist < 10000);

  const prev = { lat: 13.05, lng: 80.2824, timestampMs: 10000 };
  assert.equal(shouldSendTrackingUpdate(prev, { lat: 13.05001, lng: 80.28241, timestampMs: 12000 }), false);
  assert.equal(shouldSendTrackingUpdate(prev, { lat: 13.05001, lng: 80.28241, timestampMs: 15500 }), true);
  assert.equal(shouldSendTrackingUpdate(prev, { lat: 13.0503, lng: 80.2824, timestampMs: 11000 }), true);

  assert.equal(isLocationStale('2026-12-20T10:00:00.000Z', Date.parse('2026-12-20T10:00:35.000Z')), true);
  assert.equal(isLocationStale('2026-12-20T10:00:00.000Z', Date.parse('2026-12-20T10:00:15.000Z')), false);
  assert.equal(isFarFromVenueAlert(650, meetStart, meetStart - 2 * 60 * 1000), true);
  assert.equal(isFarFromVenueAlert(400, meetStart, meetStart), false);

  const tok = generateTripShareToken();
  assert.match(tok, /^trp_[0-9a-f]{24}$/);

  assert.equal(getCompanionAvatarUrl({ facePhoto: 'data:image/jpeg;base64,abc', photoUrl: 'https://x' }), 'data:image/jpeg;base64,abc');
  assert.equal(getCompanionAvatarUrl({ photoUrl: 'https://x' }), 'https://x');
});

test('Tamil Nadu districts cascade cleanly to non-empty city lists', () => {
  assert.ok(TN_DISTRICTS.includes('Chennai'));
  assert.ok(TN_DISTRICTS.includes('Coimbatore'));
  for (const d of TN_DISTRICTS) {
    const cities = getCitiesForDistrict(d);
    assert.ok(cities.length >= 1, `District ${d} should have at least 1 city`);
  }
});

test('notification badge formatting, calendar date grouping, and navigation target resolution work cleanly', () => {
  assert.equal(formatNotificationBadgeCount(0), null);
  assert.equal(formatNotificationBadgeCount(-2), null);
  assert.equal(formatNotificationBadgeCount(1), '1');
  assert.equal(formatNotificationBadgeCount(9), '9');
  assert.equal(formatNotificationBadgeCount(10), '9+');
  assert.equal(formatNotificationBadgeCount(42), '9+');

  const nowLocal = new Date(2026, 11, 20, 15, 30, 0).getTime();
  const todayIso = new Date(2026, 11, 20, 9, 0, 0).toISOString();
  const todayNewerIso = new Date(2026, 11, 20, 14, 0, 0).toISOString();
  const yesterdayIso = new Date(2026, 11, 19, 18, 0, 0).toISOString();
  const earlierIso = new Date(2026, 11, 10, 11, 0, 0).toISOString();

  assert.equal(getNotificationDateBucket(todayIso, nowLocal), 'Today');
  assert.equal(getNotificationDateBucket(yesterdayIso, nowLocal), 'Yesterday');
  assert.equal(getNotificationDateBucket(earlierIso, nowLocal), 'Earlier');

  const items = [
    { id: 'n_old', createdAt: earlierIso, read: true },
    { id: 'n_t1', createdAt: todayIso, read: false },
    { id: 'n_y', createdAt: yesterdayIso, read: false },
    { id: 'n_t2', createdAt: todayNewerIso, read: true },
  ];
  const allGroups = groupNotificationsByDate(items, 'all', nowLocal);
  assert.deepEqual(
    allGroups.map((g) => g.bucket),
    ['Today', 'Yesterday', 'Earlier']
  );
  assert.deepEqual(
    allGroups[0].items.map((x) => x.id),
    ['n_t2', 'n_t1']
  );

  const unreadGroups = groupNotificationsByDate(items, 'unread', nowLocal);
  assert.deepEqual(
    unreadGroups.map((g) => g.bucket),
    ['Today', 'Yesterday']
  );
  assert.deepEqual(
    unreadGroups[0].items.map((x) => x.id),
    ['n_t1']
  );

  assert.deepEqual(
    resolveNotificationTarget({ type: 'kyc_approved', title: 'Approved', message: '' }),
    { tab: 'profile', profileSubPage: 'partner_dashboard' }
  );
  assert.deepEqual(
    resolveNotificationTarget({ type: 'kyc_revoked', title: 'Revoked', message: '' }),
    { tab: 'profile', profileSubPage: 'id_verification' }
  );
  assert.deepEqual(
    resolveNotificationTarget({ type: 'payout_paid', title: 'Payout Paid', message: '' }),
    { tab: 'profile', profileSubPage: 'wallet' }
  );
  assert.deepEqual(
    resolveNotificationTarget({ type: 'info', title: 'Booking Confirmed', message: 'Your payment is confirmed' }),
    { tab: 'bookings' }
  );
});

test('UPI name matching normalizes titles/initials and scores match, partial, and mismatch accurately', () => {
  assert.equal(normalizePersonName('Mr. K. Arun Kumar'), 'k arun kumar');
  assert.equal(normalizePersonName('Dr. Priya   Selvam '), 'priya selvam');

  const exact = evaluateUpiNameMatch('Priya Selvam', 'Ms. Priya Selvam');
  assert.equal(exact.status, 'match');
  assert.equal(exact.score, 100);
  assert.equal(exact.partnerMessage, 'Name matches your ID');

  const initialMatch = evaluateUpiNameMatch('Karthik Arunachalam', 'K. Arunachalam');
  assert.equal(initialMatch.status, 'match');
  assert.ok(initialMatch.score >= 80);

  const partial = evaluateUpiNameMatch('Arun Kumar Sundaram', 'Arun Prakash');
  assert.equal(partial.status, 'partial');
  assert.equal(partial.partnerMessage, 'Name partly matches. Admin will review');

  const mismatch = evaluateUpiNameMatch('Priya Selvam', 'Ramesh Babu');
  assert.equal(mismatch.status, 'mismatch');
  assert.ok(mismatch.score < 50);
  assert.equal(mismatch.partnerMessage, "Name doesn't match your ID. Use a UPI ID registered in your own name.");
});

test('resolveUpiApprovalState gates withdrawals on mismatch, reset-on-edit, and manual admin approval', () => {
  const mismatchBlocked = resolveUpiApprovalState(
    {
      upiId: 'ramesh@okaxis',
      holderName: 'Ramesh Babu',
      updatedAt: '2026-12-20T10:00:00Z',
      history: [],
    },
    'Priya Selvam'
  );
  assert.equal(mismatchBlocked.match?.status, 'mismatch');
  assert.equal(mismatchBlocked.canWithdraw, false);
  assert.equal(mismatchBlocked.isVerifiedInName, false);

  const manualApproved = resolveUpiApprovalState(
    {
      upiId: 'ramesh@okaxis',
      holderName: 'Ramesh Babu',
      updatedAt: '2026-12-20T10:00:00Z',
      history: [],
      upiApprovalStatus: 'approved',
      upiReviewedUpiId: 'ramesh@okaxis',
      upiReviewedHolderName: 'Ramesh Babu',
    },
    'Priya Selvam'
  );
  assert.equal(manualApproved.effectiveApproval, 'approved');
  assert.equal(manualApproved.canWithdraw, true);
  assert.equal(manualApproved.isVerifiedInName, true);

  // Partner edits UPI ID -> automatically resets to pending_review and blocks withdrawal
  const editedAfterApproval = resolveUpiApprovalState(
    {
      upiId: 'newid@ybl',
      holderName: 'Priya Selvam',
      updatedAt: '2026-12-20T11:00:00Z',
      history: [],
      upiApprovalStatus: 'approved',
      upiReviewedUpiId: 'ramesh@okaxis',
      upiReviewedHolderName: 'Ramesh Babu',
    },
    'Priya Selvam'
  );
  assert.equal(editedAfterApproval.wasChangedAfterReview, true);
  assert.equal(editedAfterApproval.effectiveApproval, 'pending_review');
  assert.equal(editedAfterApproval.canWithdraw, false);
  assert.equal(editedAfterApproval.isVerifiedInName, false);
});

test('SOS admin presence, location staleness, seconds-ago label, and trail capping behave accurately', () => {
  const ref = Date.parse('2026-12-20T12:00:00Z');
  assert.equal(isAdminOnline('2026-12-20T11:59:10Z', ref), true);
  assert.equal(isAdminOnline('2026-12-20T11:56:00Z', ref), false);

  assert.equal(isSosLocationStale('2026-12-20T11:59:20Z', '2026-12-20T11:50:00Z', ref), false);
  assert.equal(isSosLocationStale('2026-12-20T11:58:00Z', '2026-12-20T11:50:00Z', ref), true);

  assert.equal(formatTimeSinceLabel('2026-12-20T11:59:48Z', ref), '12 seconds ago');
  assert.equal(formatTimeSinceLabel('2026-12-20T11:59:59Z', ref), '1 second ago');
  assert.equal(formatTimeSinceLabel('2026-12-20T11:57:00Z', ref), '3 minutes ago');

  let trail = appendSosTrailPoint([], { lat: 13.0827, lng: 80.2707 });
  trail = appendSosTrailPoint(trail, { lat: 13.08271, lng: 80.27071 }); // < 4m deduped
  assert.equal(trail.length, 1);
  trail = appendSosTrailPoint(trail, { lat: 13.085, lng: 80.272 });
  assert.equal(trail.length, 2);
});

test('permission error mapper, pre-check skip logic, and first-login permission card rules behave accurately', () => {
  const denied = getPermissionErrorDetail({ name: 'NotAllowedError' }, 'camera_mic');
  assert.equal(denied.blocked, true);
  assert.equal(denied.code, 'NotAllowedError');

  const notFound = getPermissionErrorDetail({ name: 'NotFoundError' }, 'camera');
  assert.equal(notFound.blocked, false);
  assert.equal(notFound.code, 'NotFoundError');

  const busy = getPermissionErrorDetail({ name: 'NotReadableError' }, 'camera_mic');
  assert.equal(busy.message, 'Camera is being used by another app or tab. Close it and try again.');

  const over = getPermissionErrorDetail({ name: 'OverconstrainedError' }, 'camera');
  assert.equal(over.code, 'OverconstrainedError');

  const geoDenied = getPermissionErrorDetail({ code: 1 }, 'location');
  assert.equal(geoDenied.blocked, true);
  assert.equal(geoDenied.code, 'PERMISSION_DENIED');

  const geoTimeout = getPermissionErrorDetail({ code: 3 }, 'location');
  assert.equal(geoTimeout.code, 'TIMEOUT');

  assert.equal(
    shouldSkipPermissionPreCheck(['camera', 'microphone'], { camera: 'granted', microphone: 'granted' }),
    true
  );
  assert.equal(
    shouldSkipPermissionPreCheck(['camera', 'microphone'], { camera: 'granted', microphone: 'prompt' }),
    false
  );
  assert.equal(
    shouldSkipPermissionPreCheck(['geolocation'], { geolocation: 'denied' }),
    false
  );

  assert.equal(
    shouldShowFirstLoginPermissionsCard({
      isAuthenticated: false,
      dismissed: false,
      states: { camera: 'prompt', microphone: 'prompt', geolocation: 'prompt' },
    }),
    false
  );
  assert.equal(
    shouldShowFirstLoginPermissionsCard({
      isAuthenticated: true,
      dismissed: true,
      states: { camera: 'prompt', microphone: 'prompt', geolocation: 'prompt' },
    }),
    false
  );
  assert.equal(
    shouldShowFirstLoginPermissionsCard({
      isAuthenticated: true,
      dismissed: false,
      states: { camera: 'granted', microphone: 'granted', geolocation: 'granted' },
    }),
    false
  );
  assert.equal(
    shouldShowFirstLoginPermissionsCard({
      isAuthenticated: true,
      dismissed: false,
      states: { camera: 'granted', microphone: 'prompt', geolocation: 'prompt' },
    }),
    true
  );
});

test('Firestore video fallback splits >900KB base64 into 700KB chunks, reassembles in order, and computes 30-day retention', () => {
  const sampleBytes = new Uint8Array([10, 20, 30, 40, 250, 255, 0, 127]);
  const b64 = arrayBufferToBase64(sampleBytes);
  assert.deepEqual(Array.from(base64ToUint8Array(b64)), Array.from(sampleBytes));

  const smallSplit = splitBase64IntoChunks('A'.repeat(120_000));
  assert.equal(smallSplit.chunked, false);
  assert.equal(smallSplit.inlineData.length, 120_000);
  assert.equal(smallSplit.chunks.length, 0);

  const largeSize = FIRESTORE_VIDEO_SINGLE_DOC_LIMIT + 650_000;
  const payload = Array.from({ length: largeSize }, (_, i) => String.fromCharCode(65 + (i % 26))).join('');
  const largeSplit = splitBase64IntoChunks(payload);
  assert.equal(largeSplit.chunked, true);
  assert.equal(largeSplit.inlineData, '');
  assert.equal(largeSplit.chunks.length, Math.ceil(largeSize / FIRESTORE_VIDEO_CHUNK_BYTES));
  assert.equal(largeSplit.chunks[0].length, FIRESTORE_VIDEO_CHUNK_BYTES);

  // Out-of-order chunks reassemble identically to original payload
  const shuffled = largeSplit.chunks
    .map((data, index) => ({ index, data }))
    .reverse();
  const rebuilt = reassembleBase64Chunks(largeSplit.inlineData, shuffled);
  assert.equal(rebuilt, payload);

  const refStr = buildFirestoreVideoRef('user_123', 'vid_999');
  assert.equal(refStr, 'firestore://verifications/user_123/videos/vid_999');
  assert.deepEqual(parseFirestoreVideoRef(refStr), { uid: 'user_123', videoId: 'vid_999' });
  assert.equal(parseFirestoreVideoRef('https://firebasestorage.googleapis.com/...'), null);

  assert.equal(SELFIE_VIDEO_UPLOAD_ERROR_MSG, 'Could not upload. Check your internet and try again');

  const reviewMs = Date.parse('2026-12-01T00:00:00.000Z');
  const expMs = computeVideoRetentionExpiryMs(reviewMs);
  assert.equal(expMs - reviewMs, 30 * 24 * 60 * 60 * 1000);
  assert.equal(isVideoRetentionExpired(expMs, reviewMs + 29 * 24 * 60 * 60 * 1000), false);
  assert.equal(isVideoRetentionExpired(expMs, reviewMs + 30 * 24 * 60 * 60 * 1000), true);
});

test('KYC image compression bounds, dimension scaling, and Firestore file ref helpers work accurately', () => {
  assert.equal(KYC_IMAGE_MAX_DIMENSION, 1200);
  assert.equal(KYC_IMAGE_MAX_BYTES, 250 * 1024);
  assert.equal(KYC_IMAGE_QUALITY_STEPS[0], 0.7);

  assert.deepEqual(computeScaledImageDimensions(800, 600), { width: 800, height: 600 });
  assert.deepEqual(computeScaledImageDimensions(2400, 1200), { width: 1200, height: 600 });
  assert.deepEqual(computeScaledImageDimensions(1500, 3000), { width: 600, height: 1200 });

  const idRef = buildFirestoreVerificationFileRef('uid_abc', 'idProof');
  assert.equal(idRef, 'firestore://verifications/uid_abc/files/idProof');
  assert.deepEqual(parseFirestoreVerificationFileRef(idRef), { uid: 'uid_abc', fileType: 'idProof' });

  const addrRef = buildFirestoreVerificationFileRef('uid_abc', 'addressProof');
  assert.deepEqual(parseFirestoreVerificationFileRef(addrRef), { uid: 'uid_abc', fileType: 'addressProof' });
  assert.equal(parseFirestoreVerificationFileRef('firestore://verifications/uid_abc/files/other'), null);
  assert.equal(parseFirestoreVerificationFileRef('https://storage.googleapis.com/x.jpg'), null);
});
