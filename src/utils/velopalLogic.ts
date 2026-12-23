import { APP_CONFIG } from '../config/appConfig';
import type {
  AdminPageId,
  AppNotification,
  Booking,
  BookingStatus,
  CompanionFilters,
  CompanionProfile,
  EarningsBucket,
  KycSubmissionStatus,
  NameMatchStatus,
  PartnerPayoutHistoryEntry,
  PartnerPayoutUpi,
  PartnerStats,
  PayoutRequest,
  ProfileSubPage,
  Review,
  SosTrailPoint,
  TabId,
  UpiApprovalStatus,
  UserRole,
} from '../types/velopal';

export const BANNED_CHAT_WORDS = [
  'sex',
  'sexy',
  'nude',
  'nudes',
  'escort',
  'hookup',
  'hook up',
  'date me',
  'kiss',
  'romance',
  'romantic',
  'hotel room',
  'my apartment',
  'my bedroom',
  'private room',
  'whatsapp',
  'telegram',
  'snapchat',
  'insta id',
  'send pic',
  'nsfw',
  'flirt',
  'cuddle',
  'intimate',
];

const PRIVATE_VENUE_TERMS = [
  'my home',
  'my house',
  'my flat',
  'my apartment',
  'my room',
  'hotel room',
  'bedroom',
  'private villa',
  'airbnb',
  'oyo',
  'hostel room',
  'dorm room',
  'my place',
  'your place',
  'private residence',
];

const PHONE_REGEX = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{3,5}/g;
const DIGIT_RUN_REGEX = /\d[\s.-]*\d[\s.-]*\d[\s.-]*\d[\s.-]*\d[\s.-]*\d[\s.-]*\d[\s.-]*\d[\s.-]*\d[\s.-]*\d/g;

export const AUTHORIZED_ADMIN_EMAIL = APP_CONFIG.adminEmail;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_VIDEO_BYTES = 30 * 1024 * 1024;

export function isStrictGoogleAdmin(params: {
  email?: string | null;
  emailVerified?: boolean | null;
  providerIds?: (string | null | undefined)[];
}): boolean {
  if (!params.email || params.emailVerified !== true) return false;
  if (params.email.toLowerCase() !== AUTHORIZED_ADMIN_EMAIL) return false;
  return Boolean(params.providerIds?.includes('google.com'));
}

export interface PricingBreakdown {
  hourlyRate: number;
  durationHours: number;
  totalAmount: number;
  commissionAmount: number;
  companionPayout: number;
  commissionRate: number;
}

export function calculateBookingPricing(
  hourlyRate: number,
  durationHours: number,
  commissionRate = 0.15
): PricingBreakdown {
  const safeRate = Math.max(0, Math.round(hourlyRate));
  const safeDuration = Math.max(1, Math.min(12, Math.round(durationHours)));
  const totalAmount = safeRate * safeDuration;
  const commissionAmount = Math.round(totalAmount * commissionRate);
  const companionPayout = totalAmount - commissionAmount;
  return {
    hourlyRate: safeRate,
    durationHours: safeDuration,
    totalAmount,
    commissionAmount,
    companionPayout,
    commissionRate,
  };
}

export interface UpiLinkParams {
  upiId: string;
  payeeName?: string;
  amount: number;
  bookingId: string;
  currency?: string;
}

export function buildUpiDeepLink({
  upiId,
  payeeName = 'VeloPal',
  amount,
  bookingId,
  currency = 'INR',
}: UpiLinkParams): string {
  const cleanUpi = upiId.trim();
  const cleanAmount = Math.max(0, amount).toFixed(2);
  const cleanNote = bookingId.replace(/[^a-zA-Z0-9_-]/g, '');
  const cleanName = encodeURIComponent(payeeName);
  return `upi://pay?pa=${encodeURIComponent(cleanUpi)}&pn=${cleanName}&am=${cleanAmount}&cu=${encodeURIComponent(currency)}&tn=${encodeURIComponent(cleanNote)}`;
}

export function validateUpiId(upiId: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = upiId.trim().toLowerCase();
  if (!/^[a-z0-9._-]{2,64}@[a-z]{2,32}$/.test(normalized)) {
    return { valid: false, normalized, error: 'Enter a valid UPI ID (for example: name@okicici).' };
  }
  return { valid: true, normalized };
}

export function validateUtrNumber(utr: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = utr.trim().replace(/\s+/g, '');
  if (!normalized) {
    return { valid: false, normalized, error: 'Please enter the 12-digit UPI UTR number.' };
  }
  if (!/^\d{12}$/.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'UTR must be exactly 12 digits.',
    };
  }
  return { valid: true, normalized };
}

export function validatePaymentSubmission(
  utr: string,
  hasScreenshot: boolean,
  existingUtrs: string[] = []
): { valid: boolean; normalizedUtr?: string; error?: string } {
  const trimmed = utr.trim();
  if (!trimmed && !hasScreenshot) {
    return { valid: false, error: 'Enter the 12-digit UTR number and/or upload a payment screenshot.' };
  }
  if (trimmed) {
    const check = validateUtrNumber(trimmed);
    if (!check.valid) return { valid: false, error: check.error };
    if (existingUtrs.some((u) => u.trim() === check.normalized)) {
      return { valid: false, error: 'This UTR number has already been used for another booking.' };
    }
    return { valid: true, normalizedUtr: check.normalized };
  }
  return { valid: true };
}

export function validateUploadFile(
  file: { type: string; size: number; name?: string },
  kind: 'image' | 'video'
): { valid: boolean; error?: string } {
  if (kind === 'image') {
    if (!file.type.startsWith('image/')) {
      return { valid: false, error: 'Please upload an image file (JPG, PNG, or WebP).' };
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return { valid: false, error: 'Image must be 5 MB or smaller.' };
    }
    return { valid: true };
  }
  if (!file.type.startsWith('video/')) {
    return { valid: false, error: 'Please record a valid camera video.' };
  }
  if (file.size > MAX_VIDEO_BYTES) {
    return { valid: false, error: 'Video must be 30 MB or smaller.' };
  }
  return { valid: true };
}

export function validatePincode(pin: string): { valid: boolean; normalized: string; error?: string } {
  const normalized = pin.trim().replace(/\s+/g, '');
  if (!/^\d{6}$/.test(normalized)) {
    return { valid: false, normalized, error: 'Enter a valid 6-digit Tamil Nadu pincode.' };
  }
  return { valid: true, normalized };
}

export function buildEmergencyLinks(params: {
  contactPhone?: string;
  userName: string;
  mapsUrl?: string;
  bookingId?: string;
}): { whatsappUrl: string; smsUrl: string; message: string } {
  const cleanPhone = (params.contactPhone || '').replace(/[^\d+]/g, '');
  const waPhone = cleanPhone.replace(/^\+/, '');
  const parts = [
    `SOS ALERT from ${params.userName || 'a VeloPal user'}. I need help right now.`,
    params.bookingId ? `Booking ID: ${params.bookingId}.` : '',
    params.mapsUrl ? `Live location: ${params.mapsUrl}` : 'Location unavailable — please call me immediately.',
  ].filter(Boolean);
  const message = parts.join(' ');
  const encoded = encodeURIComponent(message);
  return {
    message,
    whatsappUrl: waPhone ? `https://wa.me/${waPhone}?text=${encoded}` : `https://wa.me/?text=${encoded}`,
    smsUrl: cleanPhone ? `sms:${cleanPhone}?body=${encoded}` : `sms:?body=${encoded}`,
  };
}

export function validatePublicMeetingPlace(place: string): { valid: boolean; error?: string } {
  const trimmed = place.trim();
  if (trimmed.length < 5) {
    return { valid: false, error: 'Please specify a named public venue (e.g., Amethyst Café, Royapettah).' };
  }
  const lower = trimmed.toLowerCase();
  const matched = PRIVATE_VENUE_TERMS.find((term) => lower.includes(term));
  if (matched) {
    return {
      valid: false,
      error: `For safety, first meetings must be in a public place. "${matched}" is not allowed.`,
    };
  }
  return { valid: true };
}

export interface SanitizedMessageResult {
  text: string;
  wasFiltered: boolean;
  reasons: string[];
}

export function sanitizeChatMessage(rawText: string): SanitizedMessageResult {
  let sanitized = rawText.trim();
  const reasons: string[] = [];

  if (DIGIT_RUN_REGEX.test(sanitized)) {
    sanitized = sanitized.replace(DIGIT_RUN_REGEX, '[phone hidden]');
    reasons.push('Phone numbers are hidden for safety');
  } else {
    sanitized = sanitized.replace(PHONE_REGEX, (match) => {
      const digitsOnly = match.replace(/\D/g, '');
      if (digitsOnly.length >= 8 && digitsOnly.length <= 15) {
        if (!reasons.includes('Phone numbers are hidden for safety')) {
          reasons.push('Phone numbers are hidden for safety');
        }
        return '[phone hidden]';
      }
      return match;
    });
  }

  let foundBanned = false;
  for (const term of BANNED_CHAT_WORDS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`\\b${escaped}\\b`, 'gi');
    if (regex.test(sanitized)) {
      foundBanned = true;
      sanitized = sanitized.replace(regex, '***');
    }
  }
  if (foundBanned) {
    reasons.push('Kept chat strictly platonic and inside VeloPal');
  }

  return {
    text: sanitized.slice(0, 500),
    wasFiltered: reasons.length > 0,
    reasons,
  };
}

export function filterCompanions(
  companions: CompanionProfile[],
  filters: CompanionFilters,
  blockedUserIds: string[] = []
): CompanionProfile[] {
  const q = filters.query.trim().toLowerCase();
  return companions.filter((c) => {
    if (c.approvalStatus !== 'approved') return false;
    if (!c.isAvailable) return false;
    if (blockedUserIds.includes(c.ownerId) || blockedUserIds.includes(c.id)) return false;
    if (filters.city && c.city !== filters.city) return false;
    if (filters.activity && filters.activity !== 'All' && !c.activities.includes(filters.activity)) return false;
    if (filters.maxPrice > 0 && c.hourlyRate > filters.maxPrice) return false;
    if (filters.minRating > 0 && c.rating < filters.minRating) return false;
    if (filters.availabilityDay && filters.availabilityDay !== 'All' && !c.availabilityDays.includes(filters.availabilityDay)) {
      return false;
    }
    if (filters.verifiedOnly && !c.verified) return false;
    if (q) {
      const haystack = [
        c.name,
        c.city,
        c.district,
        c.area,
        c.tagline,
        c.bio,
        ...c.languages,
        ...c.interests,
        ...c.activities,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function isAllowedBookingTransition(
  current: BookingStatus,
  next: BookingStatus,
  actor: 'customer' | 'companion' | 'admin'
): boolean {
  if (actor === 'admin') return true;
  if (current === 'declined' || current === 'completed' || current === 'cancelled') return false;
  if (actor === 'companion') {
    if (current === 'pending' && (next === 'accepted' || next === 'declined')) return true;
    if (current === 'confirmed' && next === 'completed') return true;
    return false;
  }
  if (actor === 'customer') {
    if ((current === 'pending' || current === 'accepted') && next === 'cancelled') return true;
    if (current === 'confirmed' && next === 'completed') return true;
    return false;
  }
  return false;
}

export function computeCompanionRating(reviews: Review[]): { rating: number; count: number } {
  if (reviews.length === 0) return { rating: 0, count: 0 };
  const sum = reviews.reduce((acc, r) => acc + r.rating, 0);
  return { rating: Number((sum / reviews.length).toFixed(1)), count: reviews.length };
}

export function calculatePartnerStats(
  partnerUid: string,
  bookings: Booking[],
  payouts: PayoutRequest[],
  reviews: Review[]
): PartnerStats {
  const mine = bookings.filter((b) => b.companionOwnerId === partnerUid);
  const completedBookings = mine.filter((b) => b.status === 'completed').length;
  const upcomingBookings = mine.filter((b) =>
    ['pending', 'accepted', 'confirmed'].includes(b.status)
  ).length;
  const cancelledBookings = mine.filter((b) =>
    ['cancelled', 'declined'].includes(b.status)
  ).length;

  const totalEarnings = mine
    .filter((b) => b.paymentStatus === 'confirmed')
    .reduce((sum, b) => sum + b.companionPayout, 0);

  const myPayouts = payouts.filter((p) => p.companionOwnerId === partnerUid);
  const pendingPayout = myPayouts
    .filter((p) => p.status === 'requested')
    .reduce((sum, p) => sum + p.amount, 0);
  const paidPayout = myPayouts
    .filter((p) => p.status === 'paid')
    .reduce((sum, p) => sum + p.amount, 0);

  const availableBalance = Math.max(0, totalEarnings - pendingPayout - paidPayout);

  const myReviews = reviews.filter(
    (r) => r.targetUserId === partnerUid && r.direction === 'customer_to_companion'
  );
  const ratingStats = computeCompanionRating(myReviews);

  return {
    totalBookings: mine.length,
    completedBookings,
    upcomingBookings,
    cancelledBookings,
    totalEarnings,
    pendingPayout,
    paidPayout,
    availableBalance,
    averageRating: ratingStats.rating,
    reviewCount: ratingStats.count,
  };
}

export function buildEarningsSeries(
  partnerUid: string,
  bookings: Booking[],
  mode: 'weekly' | 'monthly',
  referenceDate = new Date()
): EarningsBucket[] {
  const confirmed = bookings.filter(
    (b) => b.companionOwnerId === partnerUid && b.paymentStatus === 'confirmed'
  );

  if (mode === 'weekly') {
    const buckets: EarningsBucket[] = [];
    for (let i = 3; i >= 0; i--) {
      const end = new Date(referenceDate);
      end.setHours(23, 59, 59, 999);
      end.setDate(end.getDate() - i * 7);
      const start = new Date(end);
      start.setHours(0, 0, 0, 0);
      start.setDate(end.getDate() - 6);

      const inBucket = confirmed.filter((b) => {
        const d = new Date(b.date || b.createdAt);
        return d >= start && d <= end;
      });
      buckets.push({
        label: i === 0 ? 'This Wk' : `W-${i}`,
        amount: inBucket.reduce((s, b) => s + b.companionPayout, 0),
        bookingsCount: inBucket.length,
      });
    }
    return buckets;
  }

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const buckets: EarningsBucket[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - i, 1);
    const yr = d.getFullYear();
    const mo = d.getMonth();
    const inBucket = confirmed.filter((b) => {
      const bd = new Date(b.date || b.createdAt);
      return bd.getFullYear() === yr && bd.getMonth() === mo;
    });
    buckets.push({
      label: monthNames[mo],
      amount: inBucket.reduce((s, b) => s + b.companionPayout, 0),
      bookingsCount: inBucket.length,
    });
  }
  return buckets;
}

export function validateHourlyRateLimits(
  rate: number,
  minRate: number,
  maxRate: number
): { valid: boolean; error?: string } {
  if (!Number.isFinite(rate) || rate < minRate) {
    return { valid: false, error: `Hourly rate must be at least ₹${minRate}.` };
  }
  if (rate > maxRate) {
    return { valid: false, error: `Hourly rate cannot exceed ₹${maxRate}.` };
  }
  return { valid: true };
}

export function formatCurrencyINR(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export const PARTNER_ONLY_SUBPAGES: ProfileSubPage[] = [
  'partner_dashboard',
  'wallet',
  'edit_listing',
];

export interface ProfileMenuConfigItem {
  id: 'my_bookings' | 'become_partner' | ProfileSubPage;
  locked: boolean;
}

/**
 * Resolves the authoritative partner verification status from Firestore user profile,
 * falling back to the KYC submission status only when the user field is absent.
 */
export function getEffectivePartnerStatus(
  userPartnerStatus?: KycSubmissionStatus | null,
  kycStatus?: 'pending' | 'approved' | 'rejected' | null
): KycSubmissionStatus {
  // Admin explicitly approved
  if (userPartnerStatus === 'approved') return 'approved';
  // User submitted or resubmitted KYC (awaiting admin/Cloud Function sync to users/{uid})
  if (kycStatus === 'pending') return 'pending';
  // Admin explicitly rejected or revoked
  if (userPartnerStatus === 'rejected' || kycStatus === 'rejected') return 'rejected';
  if (userPartnerStatus === 'pending') return 'pending';
  if (kycStatus === 'approved') return 'approved';
  return 'not_submitted';
}

/**
 * Pure mode-based Profile menu specification:
 * - Customer Mode shows ONLY: My Bookings, Terms & Conditions, Emergency Contact, Become a Partner
 * - Partner Mode not_submitted shows ONLY: ID Verification, Terms & Conditions, Emergency Contact
 * - Partner Mode pending/rejected shows Partner Dashboard, Wallet, Edit Listing as locked + ID Verification, Terms, Emergency Contact
 * - Partner Mode approved unlocks all 6 items
 */
export function getProfileMenuConfig(
  role: UserRole,
  partnerStatus: KycSubmissionStatus
): ProfileMenuConfigItem[] {
  if (role === 'customer') {
    return [
      { id: 'my_bookings', locked: false },
      { id: 'terms', locked: false },
      { id: 'emergency_contact', locked: false },
      { id: 'become_partner', locked: false },
    ];
  }

  if (partnerStatus === 'not_submitted') {
    return [
      { id: 'id_verification', locked: false },
      { id: 'terms', locked: false },
      { id: 'emergency_contact', locked: false },
    ];
  }

  const locked = partnerStatus !== 'approved';
  return [
    { id: 'partner_dashboard', locked },
    { id: 'wallet', locked },
    { id: 'edit_listing', locked },
    { id: 'id_verification', locked: false },
    { id: 'terms', locked: false },
    { id: 'emergency_contact', locked: false },
  ];
}

/**
 * Enforces strict access control for Profile sub-pages (including direct URL entry and back navigation).
 */
export function resolveProfileSubPageAccess(
  requested: ProfileSubPage,
  role: UserRole,
  partnerStatus: KycSubmissionStatus
): { allowed: boolean; redirectTo: ProfileSubPage; message?: string } {
  if (PARTNER_ONLY_SUBPAGES.includes(requested)) {
    if (role !== 'companion') {
      return {
        allowed: false,
        redirectTo: 'menu',
        message: 'Switch to Partner Mode to access partner features.',
      };
    }
    if (partnerStatus !== 'approved') {
      return {
        allowed: false,
        redirectTo: 'menu',
        message:
          partnerStatus === 'not_submitted'
            ? 'Complete ID verification to unlock your partner features.'
            : 'Available after admin approval',
      };
    }
  }
  return { allowed: true, redirectTo: requested };
}

/**
 * Returns real approved & available companions in the selected city sorted by highest rating.
 * Never fabricates placeholder entries.
 */
export function getTopRatedInCity(
  companions: CompanionProfile[],
  city: string,
  blockedUserIds: string[] = [],
  maxCount = 10
): CompanionProfile[] {
  return companions
    .filter(
      (c) =>
        c.approvalStatus === 'approved' &&
        c.isAvailable &&
        c.city === city &&
        !blockedUserIds.includes(c.ownerId) &&
        !blockedUserIds.includes(c.id)
    )
    .sort((a, b) => {
      if (b.rating !== a.rating) return b.rating - a.rating;
      if (b.reviewCount !== a.reviewCount) return b.reviewCount - a.reviewCount;
      return b.totalBookings - a.totalBookings;
    })
    .slice(0, maxCount);
}

export function formatLivenessCode(code?: string | null): string {
  if (!code) return '';
  const digits = code.replace(/\D/g, '').slice(0, 6);
  return digits.split('').join(' ');
}

export function isLivenessCodeExpired(
  expiresAtIso?: string | null,
  referenceMs = Date.now()
): boolean {
  if (!expiresAtIso) return true;
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(expMs)) return true;
  return referenceMs >= expMs;
}

export function wasVideoUploadedAfterExpiry(
  uploadedAtIso?: string | null,
  expiresAtIso?: string | null
): boolean {
  if (!uploadedAtIso || !expiresAtIso) return false;
  const upMs = Date.parse(uploadedAtIso);
  const expMs = Date.parse(expiresAtIso);
  if (!Number.isFinite(upMs) || !Number.isFinite(expMs)) return false;
  return upMs > expMs;
}

export const LIVENESS_CHECKLIST_ITEMS = [
  { key: 'faceMatchesId', label: 'Face matches the ID photo' },
  { key: 'saidCorrectNumber', label: 'Said the correct number' },
  { key: 'nameMatchesId', label: 'Name matches the ID' },
  { key: 'addressProofClear', label: 'Address proof is clear' },
] as const;

export type LivenessChecklistState = Record<(typeof LIVENESS_CHECKLIST_ITEMS)[number]['key'], boolean>;

export function isLivenessChecklistComplete(checklist?: Partial<LivenessChecklistState> | null): boolean {
  if (!checklist) return false;
  return LIVENESS_CHECKLIST_ITEMS.every((item) => checklist[item.key] === true);
}

/**
 * Generates a cryptographically random 6-digit numeric string (100000–999999)
 * using crypto.getRandomValues with rejection sampling to avoid modulo bias.
 * Never uses Math.random.
 */
export function generateCryptoLivenessCode(
  getRandomValuesFn: (arr: Uint32Array<ArrayBuffer>) => void = (arr) => {
    globalThis.crypto.getRandomValues(arr);
  }
): string {
  const range = 900000;
  const maxUnbiased = Math.floor(0x100000000 / range) * range;
  const buf = new Uint32Array(new ArrayBuffer(4));
  let value = 0;
  do {
    getRandomValuesFn(buf);
    value = buf[0] >>> 0;
  } while (value >= maxUnbiased);
  return String(100000 + (value % range));
}

export const PREFERRED_VIDEO_MIME_TYPES = [
  'video/webm;codecs=vp8,opus',
  'video/webm',
  'video/mp4',
] as const;

export function pickSupportedVideoMimeType(
  isTypeSupported?: (mime: string) => boolean
): string | undefined {
  const checker =
    isTypeSupported ??
    (typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
      ? (m: string) => MediaRecorder.isTypeSupported(m)
      : undefined);
  if (!checker) return undefined;
  return PREFERRED_VIDEO_MIME_TYPES.find((mime) => {
    try {
      return checker(mime);
    } catch {
      return false;
    }
  });
}

export type AppPermissionName = 'camera' | 'microphone' | 'geolocation';
export type AppPermissionState = 'granted' | 'denied' | 'prompt';

export interface PermissionErrorDetail {
  code: string;
  title: string;
  message: string;
  blocked: boolean;
}

export function getPermissionErrorDetail(
  err: unknown,
  kind: 'camera_mic' | 'camera' | 'location'
): PermissionErrorDetail {
  if (kind === 'location') {
    const geoCode =
      err && typeof err === 'object' && 'code' in err ? Number((err as { code?: unknown }).code) : 0;
    const errName =
      err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
    if (geoCode === 1 || errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
      return {
        code: 'PERMISSION_DENIED',
        title: 'Location blocked',
        message:
          'Location access is blocked. Tap the lock/settings icon in the address bar, set Location to Allow, then tap Try again.',
        blocked: true,
      };
    }
    if (geoCode === 2) {
      return {
        code: 'POSITION_UNAVAILABLE',
        title: 'Location unavailable',
        message: 'Could not get your GPS location. Turn on device GPS/Location services and tap Try again.',
        blocked: false,
      };
    }
    if (geoCode === 3) {
      return {
        code: 'TIMEOUT',
        title: 'Location timed out',
        message: 'GPS request timed out. Move near a window or open area and tap Try again.',
        blocked: false,
      };
    }
    return {
      code: errName || 'LOCATION_ERROR',
      title: 'Location access failed',
      message: 'Could not access location. Allow Location in browser settings and tap Try again.',
      blocked: false,
    };
  }

  const name =
    err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name || '') : '';
  const permPhrase = kind === 'camera_mic' ? 'camera and microphone' : 'camera';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      code: 'NotAllowedError',
      title: kind === 'camera_mic' ? 'Camera & microphone blocked' : 'Camera blocked',
      message: `Access is blocked. Allow ${permPhrase} for this site in your browser settings, then tap Try again.`,
      blocked: true,
    };
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      code: 'NotFoundError',
      title: kind === 'camera_mic' ? 'Camera or microphone not found' : 'Camera not found',
      message:
        kind === 'camera_mic'
          ? 'No working camera or microphone was detected on this device. Connect a device and Allow camera and microphone for this site in your browser settings, then tap Try again.'
          : 'No working camera was detected on this device. Connect a camera and Allow camera for this site in your browser settings, then tap Try again.',
      blocked: false,
    };
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      code: 'NotReadableError',
      title: kind === 'camera_mic' ? 'Camera or mic busy' : 'Camera busy',
      message: 'Camera is being used by another app or tab. Close it and try again.',
      blocked: false,
    };
  }
  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      code: 'OverconstrainedError',
      title: 'Camera setting unsupported',
      message: `Front camera constraints are not supported on this device. Allow ${permPhrase} for this site in your browser settings, then tap Try again.`,
      blocked: false,
    };
  }
  if (name === 'SecurityError') {
    return {
      code: 'SecurityError',
      title: 'HTTPS required',
      message: 'Camera requires a secure HTTPS connection. Open this site over HTTPS and tap Try again.',
      blocked: false,
    };
  }

  const rawMessage = err instanceof Error && err.message ? err.message : '';
  return {
    code: name || 'UnknownError',
    title: 'Could not start camera',
    message: rawMessage
      ? `Could not start camera: ${rawMessage}. Allow ${permPhrase} for this site in your browser settings, then tap Try again.`
      : `Allow ${permPhrase} for this site in your browser settings, then tap Try again.`,
    blocked: false,
  };
}

export function getCameraErrorMessage(err: unknown): string {
  return getPermissionErrorDetail(err, 'camera_mic').message;
}

export function shouldSkipPermissionPreCheck(
  required: AppPermissionName[],
  states: Partial<Record<AppPermissionName, AppPermissionState>>
): boolean {
  return required.length > 0 && required.every((perm) => states[perm] === 'granted');
}

export function shouldShowFirstLoginPermissionsCard(params: {
  isAuthenticated: boolean;
  dismissed: boolean;
  states: Partial<Record<AppPermissionName, AppPermissionState>>;
}): boolean {
  if (!params.isAuthenticated || params.dismissed) return false;
  const required: AppPermissionName[] = ['camera', 'microphone', 'geolocation'];
  return !shouldSkipPermissionPreCheck(required, params.states);
}

// ---------- Partner Payout UPI Helpers ----------

export const PAYOUT_UPI_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$/;

export function validatePayoutUpiId(raw: string): {
  valid: boolean;
  normalized: string;
  error?: string;
} {
  const normalized = raw.trim().toLowerCase();
  if (!normalized) {
    return { valid: false, normalized: '', error: 'Enter your UPI ID (e.g. name@okaxis).' };
  }
  if (normalized.length > 100) {
    return { valid: false, normalized, error: 'UPI ID is too long.' };
  }
  if (!PAYOUT_UPI_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Enter a valid UPI ID like name@okaxis or 9876543210@ybl.',
    };
  }
  return { valid: true, normalized };
}

export function maskUpiId(upiId?: string | null): string {
  const clean = (upiId || '').trim();
  const atIndex = clean.indexOf('@');
  if (atIndex <= 0) return clean;
  const local = clean.slice(0, atIndex);
  const handle = clean.slice(atIndex);
  if (local.length <= 3) {
    return `${local[0]}***${handle}`;
  }
  return `${local.slice(0, 3)}****${handle}`;
}

export function appendUpiHistory(
  existing: PartnerPayoutHistoryEntry[] | undefined,
  oldValue: string,
  newValue: string,
  timestampIso: string
): PartnerPayoutHistoryEntry[] {
  const base = Array.isArray(existing) ? existing : [];
  if (!newValue) return base.slice(0, 5);
  const entry: PartnerPayoutHistoryEntry = {
    oldValue,
    newValue,
    timestamp: timestampIso,
  };
  return [entry, ...base].slice(0, 5);
}

export function canChangePayoutUpi(
  payouts: Pick<PayoutRequest, 'companionOwnerId' | 'status' | 'createdAt'>[],
  partnerUid: string,
  nowMs = Date.now()
): { allowed: boolean; reason?: string } {
  if (!partnerUid) return { allowed: false, reason: 'Sign in required.' };
  const recentPending = payouts.find((p) => {
    if (p.companionOwnerId !== partnerUid) return false;
    if (p.status !== 'requested') return false;
    const createdMs = Date.parse(p.createdAt);
    if (!Number.isFinite(createdMs)) return true;
    return nowMs - createdMs <= 24 * 60 * 60 * 1000;
  });
  if (recentPending) {
    return {
      allowed: false,
      reason: 'UPI ID is locked for 24 hours while a payout request is pending.',
    };
  }
  return { allowed: true };
}

// ---------- Live Meetup Tracking & Distance Helpers ----------

export function parseBookingStartMs(dateStr: string, timeSlot: string): number | null {
  const d = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [y, m, day] = d.split('-').map(Number);

  const slot = timeSlot.trim();
  const m12 = slot.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)$/i);
  const m24 = slot.match(/^(\d{1,2}):(\d{2})$/);
  let hours = 0;
  let minutes = 0;
  if (m12) {
    hours = Number(m12[1]);
    minutes = Number(m12[2] || '0');
    const mer = m12[3].toUpperCase();
    if (mer === 'PM' && hours !== 12) hours += 12;
    if (mer === 'AM' && hours === 12) hours = 0;
  } else if (m24) {
    hours = Number(m24[1]);
    minutes = Number(m24[2]);
  } else {
    return null;
  }
  const dt = new Date(y, m - 1, day, hours, minutes, 0, 0);
  const ms = dt.getTime();
  return Number.isFinite(ms) ? ms : null;
}

export function getTrackingWindowState(
  booking: Pick<Booking, 'status' | 'date' | 'timeSlot' | 'durationHours' | 'trackingStatus'>,
  nowMs = Date.now()
): {
  allowed: boolean;
  phase: 'unavailable' | 'too_early' | 'open' | 'ended';
  message: string;
  startMs: number | null;
  endMs: number | null;
} {
  if (booking.trackingStatus === 'finished' || booking.status === 'completed' || booking.status === 'cancelled') {
    return {
      allowed: false,
      phase: 'ended',
      message: 'This meetup has ended. Live tracking is closed.',
      startMs: null,
      endMs: null,
    };
  }
  if (booking.status !== 'confirmed') {
    return {
      allowed: false,
      phase: 'unavailable',
      message: 'Live tracking unlocks once booking payment is confirmed.',
      startMs: null,
      endMs: null,
    };
  }
  const startMs = parseBookingStartMs(booking.date, booking.timeSlot);
  if (startMs === null) {
    return {
      allowed: true,
      phase: 'open',
      message: 'Live meetup tracking is active.',
      startMs: null,
      endMs: null,
    };
  }
  const durationMs = Math.max(1, Number(booking.durationHours || 1)) * 60 * 60 * 1000;
  const openAtMs = startMs - 30 * 60 * 1000;
  const closeAtMs = startMs + durationMs + 30 * 60 * 1000;

  if (nowMs < openAtMs) {
    const minsLeft = Math.ceil((openAtMs - nowMs) / 60000);
    const label =
      minsLeft >= 60
        ? `${Math.floor(minsLeft / 60)}h ${minsLeft % 60}m`
        : `${minsLeft} min`;
    return {
      allowed: false,
      phase: 'too_early',
      message: `Live tracking opens 30 min before your meet (in ${label}).`,
      startMs,
      endMs: closeAtMs,
    };
  }
  if (nowMs > closeAtMs) {
    return {
      allowed: false,
      phase: 'ended',
      message: 'Live tracking window closed 30 min after scheduled meet end.',
      startMs,
      endMs: closeAtMs,
    };
  }
  return {
    allowed: true,
    phase: 'open',
    message: 'Live meetup tracking is open.',
    startMs,
    endMs: closeAtMs,
  };
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistanceLabel(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '—';
  if (meters < 1000) return `${Math.round(meters)} m away`;
  return `${(meters / 1000).toFixed(1)} km away`;
}

export function formatArrivingLabel(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return 'Location active';
  if (meters <= 120) return 'At the venue';
  if (meters <= 500) return 'Arriving soon (~2 min walk)';
  const mins = Math.max(2, Math.round(meters / 250));
  return `Est. ${mins} min away`;
}

export function shouldSendTrackingUpdate(
  prev: { lat: number; lng: number; timestampMs: number } | null,
  next: { lat: number; lng: number; timestampMs: number }
): boolean {
  if (!prev) return true;
  const elapsedMs = next.timestampMs - prev.timestampMs;
  if (elapsedMs >= 5000) return true;
  const movedMeters = haversineDistanceMeters(prev.lat, prev.lng, next.lat, next.lng);
  return movedMeters >= 15;
}

export function isLocationStale(updatedAtIso: string, nowMs = Date.now()): boolean {
  const ms = Date.parse(updatedAtIso);
  if (!Number.isFinite(ms)) return false;
  return nowMs - ms > 30 * 1000;
}

export function isFarFromVenueAlert(
  distanceMeters: number,
  meetStartMs: number | null,
  nowMs = Date.now()
): boolean {
  if (!Number.isFinite(distanceMeters) || meetStartMs === null) return false;
  return nowMs >= meetStartMs - 5 * 60 * 1000 && distanceMeters > 500;
}

export function formatRelativeSecondsAgo(updatedAtIso: string, nowMs = Date.now()): string {
  const ms = Date.parse(updatedAtIso);
  if (!Number.isFinite(ms)) return 'just now';
  const sec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (sec < 8) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  return `${Math.floor(min / 60)}h ago`;
}

export function generateTripShareToken(): string {
  const bytes = new Uint8Array(12);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `trp_${hex}`;
}

export function getCompanionAvatarUrl(
  companion: Pick<CompanionProfile, 'facePhoto' | 'photoUrl'> | null | undefined
): string {
  if (!companion) return '';
  return companion.facePhoto || companion.photoUrl || '';
}

export interface CompanionCardBadges {
  hasBackgroundCheck: boolean;
  topRatedActivity: string | null;
}

export function getCompanionCardBadges(
  companion: Pick<CompanionProfile, 'verified' | 'approvalStatus' | 'rating' | 'reviewCount' | 'activities'>
): CompanionCardBadges {
  const hasBackgroundCheck =
    companion.approvalStatus === 'approved' && Boolean(companion.verified);
  const isTopRated =
    companion.reviewCount > 0 &&
    companion.rating >= 4.5 &&
    Array.isArray(companion.activities) &&
    companion.activities.length > 0;
  const topRatedActivity = isTopRated ? companion.activities[0].trim() || null : null;
  return { hasBackgroundCheck, topRatedActivity };
}

// ---------- In-App Notification Helpers ----------

export type NotificationDateBucket = 'Today' | 'Yesterday' | 'Earlier';

export interface NotificationTarget {
  tab: TabId;
  profileSubPage?: ProfileSubPage;
  openSos?: boolean;
  adminPage?: AdminPageId;
}

export function formatNotificationBadgeCount(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  const whole = Math.floor(count);
  return whole > 9 ? '9+' : String(whole);
}

export function getNotificationDateBucket(
  createdAtIso: string,
  nowMs = Date.now()
): NotificationDateBucket {
  const ms = Date.parse(createdAtIso);
  if (!Number.isFinite(ms)) return 'Earlier';
  const now = new Date(nowMs);
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1).getTime();
  if (ms >= todayStart) return 'Today';
  if (ms >= yesterdayStart) return 'Yesterday';
  return 'Earlier';
}

export function groupNotificationsByDate<T extends { createdAt: string; read?: boolean }>(
  items: T[],
  filter: 'all' | 'unread' = 'all',
  nowMs = Date.now()
): Array<{ bucket: NotificationDateBucket; items: T[] }> {
  const filtered = filter === 'unread' ? items.filter((n) => !n.read) : items;
  const sorted = [...filtered].sort((a, b) => {
    const msA = Date.parse(a.createdAt);
    const msB = Date.parse(b.createdAt);
    if (Number.isFinite(msA) && Number.isFinite(msB) && msA !== msB) {
      return msB - msA;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  const groups: Record<NotificationDateBucket, T[]> = {
    Today: [],
    Yesterday: [],
    Earlier: [],
  };
  for (const item of sorted) {
    groups[getNotificationDateBucket(item.createdAt, nowMs)].push(item);
  }

  const order: NotificationDateBucket[] = ['Today', 'Yesterday', 'Earlier'];
  return order
    .filter((bucket) => groups[bucket].length > 0)
    .map((bucket) => ({ bucket, items: groups[bucket] }));
}

export function resolveNotificationTarget(
  notif: Pick<AppNotification, 'type' | 'title' | 'message'>
): NotificationTarget {
  switch (notif.type) {
    case 'kyc_approved':
      return { tab: 'profile', profileSubPage: 'partner_dashboard' };
    case 'kyc_rejected':
    case 'kyc_revoked':
      return { tab: 'profile', profileSubPage: 'id_verification' };
    case 'payout_paid':
      return { tab: 'profile', profileSubPage: 'wallet' };
    case 'payment_submitted':
      return { tab: 'profile', adminPage: 'payments' };
    case 'safety_alert':
      return { tab: 'profile', profileSubPage: 'emergency_contact', openSos: true };
    case 'info':
    default: {
      const text = `${notif.title} ${notif.message}`.toLowerCase();
      if (text.includes('upi')) {
        return { tab: 'profile', profileSubPage: 'wallet' };
      }
      if (text.includes('payment') || text.includes('booking') || text.includes('meetup')) {
        return { tab: 'bookings' };
      }
      return { tab: 'profile', profileSubPage: 'menu' };
    }
  }
}

// ---------- Partner Verified Name vs UPI Holder Name Match ----------

const NAME_TITLES = new Set([
  'mr',
  'mrs',
  'ms',
  'miss',
  'mx',
  'dr',
  'prof',
  'sri',
  'shri',
  'smt',
  'thiru',
  'thirumathi',
  'selvi',
  'kumari',
]);

export function normalizePersonName(name?: string | null): string {
  if (!name) return '';
  const cleaned = name
    .toLowerCase()
    .replace(/\./g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  const tokens = cleaned.split(' ').filter((tok) => tok.length > 0 && !NAME_TITLES.has(tok));
  return tokens.join(' ').trim();
}

function levenshteinDistance(a: string, b: string): number {
  if (a === b) return 0;
  if (!a) return b.length;
  if (!b) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const prev = new Array<number>(cols);
  const curr = new Array<number>(cols);
  for (let j = 0; j < cols; j += 1) prev[j] = j;
  for (let i = 1; i < rows; i += 1) {
    curr[0] = i;
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j < cols; j += 1) prev[j] = curr[j];
  }
  return prev[cols - 1];
}

function stringSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return Math.max(0, 1 - levenshteinDistance(a, b) / maxLen);
}

export interface UpiNameMatchResult {
  status: NameMatchStatus;
  score: number;
  partnerMessage: string;
  adminLabel: string;
}

export function evaluateUpiNameMatch(
  verifiedName?: string | null,
  holderName?: string | null
): UpiNameMatchResult {
  const normVerified = normalizePersonName(verifiedName);
  const normHolder = normalizePersonName(holderName);

  if (!normVerified || !normHolder) {
    return {
      status: 'mismatch',
      score: 0,
      partnerMessage: "Name doesn't match your ID. Use a UPI ID registered in your own name.",
      adminLabel: 'Mismatch (0%)',
    };
  }

  if (normVerified === normHolder) {
    return {
      status: 'match',
      score: 100,
      partnerMessage: 'Name matches your ID',
      adminLabel: 'Match (100%)',
    };
  }

  // Collapse spaces for cases like "Arun Kumar" vs "Arunkumar"
  const compactVerified = normVerified.replace(/\s+/g, '');
  const compactHolder = normHolder.replace(/\s+/g, '');
  if (compactVerified === compactHolder) {
    return {
      status: 'match',
      score: 96,
      partnerMessage: 'Name matches your ID',
      adminLabel: 'Match (96%)',
    };
  }

  const vTokens = normVerified.split(' ');
  const hTokens = normHolder.split(' ');

  // Pairwise greedy token matching supporting initials (e.g. "k" <-> "karthik") and fuzzy spelling
  const usedH = new Set<number>();
  let fullTokenMatches = 0;
  let weightedScoreSum = 0;

  for (const vt of vTokens) {
    let bestScore = 0;
    let bestIdx = -1;
    for (let j = 0; j < hTokens.length; j += 1) {
      if (usedH.has(j)) continue;
      const ht = hTokens[j];
      let tokScore = 0;
      if (vt === ht) {
        tokScore = 1;
      } else if (vt.length === 1 && ht.startsWith(vt)) {
        tokScore = 0.86;
      } else if (ht.length === 1 && vt.startsWith(ht)) {
        tokScore = 0.86;
      } else {
        const sim = stringSimilarity(vt, ht);
        tokScore = sim >= 0.72 ? sim : sim * 0.6;
      }
      if (tokScore > bestScore) {
        bestScore = tokScore;
        bestIdx = j;
      }
    }
    if (bestIdx >= 0 && bestScore > 0.35) {
      usedH.add(bestIdx);
      weightedScoreSum += bestScore;
      if (bestScore >= 0.85 && vt.length >= 2) {
        fullTokenMatches += 1;
      }
    }
  }

  const minTokenCount = Math.min(vTokens.length, hTokens.length);
  const maxTokenCount = Math.max(vTokens.length, hTokens.length);
  const coverageMax = maxTokenCount > 0 ? weightedScoreSum / maxTokenCount : 0;
  const coverageMin = minTokenCount > 0 ? weightedScoreSum / minTokenCount : 0;
  const tokenCoverage = coverageMax * 0.6 + coverageMin * 0.4;

  // Order-insensitive sorted full string similarity
  const sortedV = [...vTokens].sort().join(' ');
  const sortedH = [...hTokens].sort().join(' ');
  const wholeSim = Math.max(
    stringSimilarity(normVerified, normHolder),
    stringSimilarity(sortedV, sortedH),
    stringSimilarity(compactVerified, compactHolder)
  );

  // If no multi-letter token matches well and wholeSim is low, penalize single-initial coincidence
  let combined = Math.round((tokenCoverage * 0.68 + wholeSim * 0.32) * 100);
  if (fullTokenMatches === 0 && wholeSim < 0.72) {
    combined = Math.min(combined, 45);
  } else if (fullTokenMatches >= 1 && combined < 52) {
    // At least one full multi-letter name token matches -> partial review by admin
    combined = 52;
  }
  const score = Math.max(0, Math.min(100, combined));

  if (score >= 80) {
    return {
      status: 'match',
      score,
      partnerMessage: 'Name matches your ID',
      adminLabel: `Match (${score}%)`,
    };
  }
  if (score >= 50) {
    return {
      status: 'partial',
      score,
      partnerMessage: 'Name partly matches. Admin will review',
      adminLabel: `Partial (${score}%)`,
    };
  }
  return {
    status: 'mismatch',
    score,
    partnerMessage: "Name doesn't match your ID. Use a UPI ID registered in your own name.",
    adminLabel: `Mismatch (${score}%)`,
  };
}

export interface ResolvedUpiApprovalState {
  hasUpi: boolean;
  match: UpiNameMatchResult | null;
  effectiveApproval: UpiApprovalStatus;
  wasChangedAfterReview: boolean;
  canWithdraw: boolean;
  withdrawBlockReason?: string;
  isVerifiedInName: boolean;
}

export function resolveUpiApprovalState(
  payout: PartnerPayoutUpi | null | undefined,
  verifiedName?: string | null
): ResolvedUpiApprovalState {
  if (!payout || !payout.upiId) {
    return {
      hasUpi: false,
      match: null,
      effectiveApproval: 'pending_review',
      wasChangedAfterReview: false,
      canWithdraw: false,
      withdrawBlockReason: 'Add your payout UPI ID first.',
      isVerifiedInName: false,
    };
  }

  const match = evaluateUpiNameMatch(verifiedName, payout.holderName);
  const normalizedCurrentUpi = payout.upiId.trim().toLowerCase();
  const normalizedCurrentHolder = payout.holderName.trim().toLowerCase();
  const hasPreviousReview = Boolean(payout.upiReviewedUpiId || payout.upiReviewedHolderName);
  const reviewedMatchesCurrent =
    hasPreviousReview &&
    (payout.upiReviewedUpiId || '').trim().toLowerCase() === normalizedCurrentUpi &&
    (payout.upiReviewedHolderName || '').trim().toLowerCase() === normalizedCurrentHolder;

  const wasChangedAfterReview = hasPreviousReview && !reviewedMatchesCurrent;

  let effectiveApproval: UpiApprovalStatus = 'pending_review';
  if (reviewedMatchesCurrent && payout.upiApprovalStatus === 'approved') {
    effectiveApproval = 'approved';
  } else if (reviewedMatchesCurrent && payout.upiApprovalStatus === 'rejected') {
    effectiveApproval = 'rejected';
  }

  if (effectiveApproval === 'approved') {
    return {
      hasUpi: true,
      match,
      effectiveApproval,
      wasChangedAfterReview,
      canWithdraw: true,
      isVerifiedInName: true,
    };
  }

  if (effectiveApproval === 'rejected') {
    return {
      hasUpi: true,
      match,
      effectiveApproval,
      wasChangedAfterReview,
      canWithdraw: false,
      withdrawBlockReason:
        payout.upiRejectionReason ||
        'Your payout UPI was rejected by admin. Update it with a UPI ID registered in your verified name.',
      isVerifiedInName: false,
    };
  }

  if (wasChangedAfterReview) {
    return {
      hasUpi: true,
      match,
      effectiveApproval: 'pending_review',
      wasChangedAfterReview: true,
      canWithdraw: false,
      withdrawBlockReason:
        'You changed your UPI details. Withdrawals are paused until admin re-verifies.',
      isVerifiedInName: false,
    };
  }

  if (match.status === 'mismatch') {
    return {
      hasUpi: true,
      match,
      effectiveApproval: 'pending_review',
      wasChangedAfterReview: false,
      canWithdraw: false,
      withdrawBlockReason:
        "Name doesn't match your ID. Withdrawals are disabled until admin approves manually.",
      isVerifiedInName: false,
    };
  }

  if (match.status === 'partial') {
    return {
      hasUpi: true,
      match,
      effectiveApproval: 'pending_review',
      wasChangedAfterReview: false,
      canWithdraw: false,
      withdrawBlockReason:
        'Name partly matches. Withdrawals unlock once admin approves your UPI.',
      isVerifiedInName: false,
    };
  }

  return {
    hasUpi: true,
    match,
    effectiveApproval: 'pending_review',
    wasChangedAfterReview: false,
    canWithdraw: true,
    isVerifiedInName: false,
  };
}

// ---------- Admin SOS Presence & Live Trail Helpers ----------

export function isAdminOnline(lastSeenAtIso?: string | null, nowMs = Date.now()): boolean {
  if (!lastSeenAtIso) return false;
  const ms = Date.parse(lastSeenAtIso);
  if (!Number.isFinite(ms)) return false;
  return nowMs - ms <= 120 * 1000;
}

export function isSosLocationStale(
  locationUpdatedAtIso?: string | null,
  createdAtIso?: string | null,
  nowMs = Date.now()
): boolean {
  const target = locationUpdatedAtIso || createdAtIso;
  if (!target) return false;
  const ms = Date.parse(target);
  if (!Number.isFinite(ms)) return false;
  return nowMs - ms > 60 * 1000;
}

export function formatTimeSinceLabel(iso?: string | null, nowMs = Date.now()): string {
  if (!iso) return 'Unknown';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return 'Just now';
  const sec = Math.max(0, Math.floor((nowMs - ms) / 1000));
  if (sec < 60) return `${sec} ${sec === 1 ? 'second' : 'seconds'} ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} ${min === 1 ? 'minute' : 'minutes'} ago`;
  const hr = Math.floor(min / 60);
  return `${hr} ${hr === 1 ? 'hour' : 'hours'} ago`;
}

export function appendSosTrailPoint(
  existing: SosTrailPoint[] | undefined,
  next: SosTrailPoint,
  maxPoints = 35
): SosTrailPoint[] {
  const base = Array.isArray(existing) ? existing.slice() : [];
  if (!Number.isFinite(next.lat) || !Number.isFinite(next.lng)) return base.slice(-maxPoints);
  const last = base[base.length - 1];
  if (last && haversineDistanceMeters(last.lat, last.lng, next.lat, next.lng) < 4) {
    return base.slice(-maxPoints);
  }
  base.push({
    lat: Number(next.lat.toFixed(6)),
    lng: Number(next.lng.toFixed(6)),
  });
  return base.slice(-maxPoints);
}

// ---------- Selfie Video Firestore Fallback & Chunking Helpers ----------

export const FIRESTORE_VIDEO_SINGLE_DOC_LIMIT = 900_000;
export const FIRESTORE_VIDEO_CHUNK_BYTES = 700_000;
export const SELFIE_VIDEO_UPLOAD_ERROR_MSG = 'Could not upload. Check your internet and try again';
export const VIDEO_RETENTION_DAYS = 30;
export const SELFIE_VIDEO_RECORDER_CONSTRAINTS = {
  videoBitsPerSecond: 250_000,
  audioBitsPerSecond: 32_000,
  width: 480,
  height: 640,
} as const;

export function buildFirestoreVideoRef(uid: string, videoId: string): string {
  return `firestore://verifications/${uid}/videos/${videoId}`;
}

export function parseFirestoreVideoRef(
  url?: string | null
): { uid: string; videoId: string } | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const match = /^firestore:\/\/verifications\/([a-zA-Z0-9_-]+)\/videos\/([a-zA-Z0-9_-]+)$/.exec(trimmed);
  if (!match) return null;
  return { uid: match[1], videoId: match[2] };
}

export function arrayBufferToBase64(input: ArrayBuffer | Uint8Array): string {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength === 0) return '';
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

export function base64ToUint8Array(base64Input: string): Uint8Array {
  const cleaned = base64Input.includes(',') ? base64Input.split(',')[1] || '' : base64Input;
  const normalized = cleaned.replace(/\s+/g, '');
  if (!normalized) return new Uint8Array(0);
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(normalized, 'base64'));
  }
  const binary = atob(normalized);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function splitBase64IntoChunks(
  base64: string,
  maxSingleDocChars = FIRESTORE_VIDEO_SINGLE_DOC_LIMIT,
  chunkSizeChars = FIRESTORE_VIDEO_CHUNK_BYTES
): { chunked: boolean; inlineData: string; chunks: string[] } {
  if (!base64) {
    return { chunked: false, inlineData: '', chunks: [] };
  }
  if (base64.length <= maxSingleDocChars) {
    return { chunked: false, inlineData: base64, chunks: [] };
  }
  const step = Math.max(1000, chunkSizeChars);
  const chunks: string[] = [];
  for (let i = 0; i < base64.length; i += step) {
    chunks.push(base64.slice(i, i + step));
  }
  return { chunked: true, inlineData: '', chunks };
}

export function reassembleBase64Chunks(
  inlineData: string | undefined | null,
  chunkDocs: Array<{ index: number; data: string }>
): string {
  if (inlineData && inlineData.length > 0) {
    return inlineData;
  }
  if (!Array.isArray(chunkDocs) || chunkDocs.length === 0) {
    return '';
  }
  return [...chunkDocs]
    .sort((a, b) => a.index - b.index)
    .map((c) => c.data || '')
    .join('');
}

export function computeVideoRetentionExpiryMs(
  reviewedAtMs = Date.now(),
  days = VIDEO_RETENTION_DAYS
): number {
  return reviewedAtMs + Math.max(1, days) * 24 * 60 * 60 * 1000;
}

export function isVideoRetentionExpired(
  expiresAtMsOrIso: number | string | null | undefined,
  nowMs = Date.now()
): boolean {
  if (expiresAtMsOrIso === null || expiresAtMsOrIso === undefined) return false;
  const expMs =
    typeof expiresAtMsOrIso === 'number'
      ? expiresAtMsOrIso
      : Date.parse(expiresAtMsOrIso);
  if (!Number.isFinite(expMs)) return false;
  return nowMs >= expMs;
}

// ---------- KYC Image Compression & Firestore File Fallback Helpers ----------

export type VerificationFileType = 'idProof' | 'addressProof';

export const KYC_IMAGE_MAX_DIMENSION = 1200;
export const KYC_IMAGE_MAX_BYTES = 250 * 1024;
export const KYC_IMAGE_QUALITY_STEPS = [0.7, 0.6, 0.5, 0.4, 0.3, 0.25] as const;

export function computeScaledImageDimensions(
  width: number,
  height: number,
  maxDimension = KYC_IMAGE_MAX_DIMENSION
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(width));
  const safeH = Math.max(1, Math.round(height));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxDimension) {
    return { width: safeW, height: safeH };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(safeW * scale)),
    height: Math.max(1, Math.round(safeH * scale)),
  };
}

export function buildFirestoreVerificationFileRef(
  uid: string,
  fileType: VerificationFileType
): string {
  return `firestore://verifications/${uid}/files/${fileType}`;
}

export function parseFirestoreVerificationFileRef(
  url?: string | null
): { uid: string; fileType: VerificationFileType } | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const match = /^firestore:\/\/verifications\/([a-zA-Z0-9_-]+)\/files\/(idProof|addressProof)$/.exec(
    trimmed
  );
  if (!match) return null;
  return { uid: match[1], fileType: match[2] as VerificationFileType };
}

export function buildFirestorePaymentProofRef(bookingId: string): string {
  return `firestore://payments/${bookingId}/proof/screenshot`;
}

export function parseFirestorePaymentProofRef(
  url?: string | null
): { bookingId: string } | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const match = /^firestore:\/\/payments\/([a-zA-Z0-9_-]+)\/proof\/screenshot$/.exec(trimmed);
  if (!match) return null;
  return { bookingId: match[1] };
}
