import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { APP_CONFIG, getDistrictForCity } from '../config/appConfig';
import {
  auth,
  db,
  handleGoogleRedirectResult,
  logOut,
  OperationType,
  handleFirestoreError,
  signInWithEmail,
  signInWithGooglePopup,
  signUpWithEmail,
  testConnection,
  uploadVerificationFile,
} from '../services/firebase';
import {
  AUTH_ERROR_MESSAGES,
  evaluateAuthUser,
  getAuthStatus,
  isGoogleSignIn,
  isSessionExpiredError,
  refreshAuthVerification,
  resendVerificationEmail,
  type AuthStatus,
} from '../services/authStatus';
import { uploadPaymentScreenshotWithFallback } from '../services/paymentProofService';
import {
  markVerificationVideosReviewed,
  uploadSelfieVideoWithFallback,
  uploadVerificationImageWithFallback,
} from '../services/selfieVideoService';
import { sendSosEmailFallback } from '../services/sosNotifier';
import { compressCompanionPhotoPair } from '../services/imageCompression';
import { installGlobalErrorHandlers, recordFailedUploadToday, trackFirestoreOp } from '../services/errorLogger';
import {
  TOO_MANY_REQUESTS_DEFAULT_SECONDS,
  calculateCancellationRefund,
  checkBookingEligibility,
  checkRateLimit,
  clearOfflineQueue,
  createDeterministicBookingId,
  executeRecaptchaToken,
  findConflictingBooking,
  formatCountdownMMSS,
  formatWaitDuration,
  getOfflineQueue,
  isLowEndDevice,
  isNetworkError,
  isTooManyRequestsError,
  recordFailureCooldown,
  recordRateAction,
  retryReadWithBackoff,
} from '../utils/productionGuards';
import type {
  AdminPresence,
  AppNotification,
  Booking,
  BookingStatus,
  ChatMessage,
  CityAlert,
  CompanionProfile,
  IdVerification,
  KycSubmissionStatus,
  LiveLocationDoc,
  PartnerKycSubmission,
  PartnerLivenessCode,
  PartnerPayoutUpi,
  PartnerStats,
  PaymentConfig,
  PaymentRecord,
  PaymentUpiChangeLog,
  ErrorLogEntry,
  PayoutRequest,
  PlatformSettings,
  RefundRequest,
  RefundStatus,
  Review,
  SafetyReport,
  SosAlert,
  SosTrailPoint,
  TrackingMeetStatus,
  UserProfile,
  UserRole,
} from '../types/velopal';
import {
  appendSosTrailPoint,
  appendUpiHistory,
  calculateBookingPricing,
  calculatePartnerStats,
  canChangePayoutUpi,
  computeCompanionRating,
  evaluateUpiNameMatch,
  generateCryptoLivenessCode,
  generateTripShareToken,
  getEffectivePartnerStatus,
  isStrictGoogleAdmin,
  resolveUpiApprovalState,
  sanitizeChatMessage,
  SELFIE_VIDEO_UPLOAD_ERROR_MSG,
  validateHourlyRateLimits,
  validatePaymentSubmission,
  validatePayoutUpiId,
  validatePincode,
  validateUpiId,
} from '../utils/velopalLogic';

const PREFS_KEY = 'velopal_prefs_v2';
const FIRST_RUN_KEY = 'velopal_first_run_v1';

interface StoredPrefs {
  theme: 'light' | 'dark';
  termsAccepted: boolean;
  termsVersion?: string;
  termsAcceptedAt?: string;
  selectedCity: string;
  notifiedCities: string[];
  activeRole?: UserRole;
  bookmarkedIds?: string[];
  firstRunDone?: boolean;
  reduceEffects?: boolean;
}

function readPrefs(): Partial<StoredPrefs> {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

const EMPTY_PROFILE: UserProfile = {
  uid: '',
  displayName: 'Guest',
  role: 'customer',
  city: 'Chennai',
  district: 'Chennai',
  area: '',
  phone: '',
  emergencyContactName: '',
  emergencyContactPhone: '',
  upiId: '',
  idVerificationStatus: 'none',
  partnerStatus: 'not_submitted',
  partnerRejectionReason: '',
  platonicTermsAccepted: false,
  ageConfirmed: false,
  isAdmin: false,
  blockedUserIds: [],
};

export interface ToastMessage {
  id: string;
  text: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

export interface CreateBookingInput {
  companion: CompanionProfile;
  activity: string;
  date: string;
  timeSlot: string;
  durationHours: number;
  meetingPlace: string;
  platonicConfirmed: boolean;
}

export interface SavePartnerInput {
  name: string;
  city: string;
  district: string;
  area: string;
  tagline: string;
  bio: string;
  hourlyRate: number;
  languages: string[];
  interests: string[];
  activities: string[];
  availabilityDays: string[];
  isAvailable: boolean;
  photoUrl?: string;
  facePhoto?: string | null;
  removeFacePhoto?: boolean;
}

export interface SubmitPartnerKycInput {
  docType: PartnerKycSubmission['docType'];
  idProofFile: File;
  addressProofFile: File;
  selfieVideoBlob?: Blob | null;
  selfieVideoUrl?: string;
  selfieVideoUploadedAt?: string;
  selfieVideoDurationSec: number;
  livenessCode?: string;
  livenessCodeId?: string;
  livenessCodeCreatedAt?: string;
  livenessCodeExpiresAt?: string;
  fullAddress: string;
  district: string;
  city: string;
  pincode: string;
  termsVersion: string;
  termsAcceptedAt: string;
  onProgress?: (percent: number) => void;
}

interface VeloPalContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  reduceEffects: boolean;
  toggleReduceEffects: () => void;
  isOnline: boolean;
  pendingOfflineCount: number;
  firstRunDone: boolean;
  completeFirstRun: () => void;
  authReady: boolean;
  authStatus: AuthStatus;
  lastAuthErrorCode: string | null;
  lastBookingError: string | null;
  getLastBookingError: () => string | null;
  clearLastBookingError: () => void;
  resendVerification: () => Promise<{ ok: boolean; error?: string; rateLimited?: boolean }>;
  refreshEmailVerification: () => Promise<AuthStatus>;
  firebaseUser: FirebaseUser | null;
  profile: UserProfile;
  isAuthenticated: boolean;
  isAdmin: boolean;
  termsAccepted: boolean;
  termsAcceptedAt?: string;
  termsVersion?: string;
  acceptTermsAndAge: () => void;
  recordTermsAcceptance: (version?: string) => Promise<string>;
  selectedCity: string;
  setSelectedCity: (city: string) => void;
  platformSettings: PlatformSettings;
  paymentConfig: PaymentConfig;
  paymentUpiLogs: PaymentUpiChangeLog[];
  companions: CompanionProfile[];
  myCompanionListing: CompanionProfile | null;
  myPartnerKyc: PartnerKycSubmission | null;
  partnerKycList: PartnerKycSubmission[];
  myLivenessCode: PartnerLivenessCode | null;
  allLivenessCodes: Record<string, PartnerLivenessCode>;
  requestLivenessCode: () => Promise<{ ok: boolean; error?: string }>;
  uploadSelfieVideo: (
    blob: Blob,
    durationSec: number,
    onProgress: (percent: number) => void
  ) => Promise<{ ok: boolean; url?: string; uploadedAt?: string; error?: string }>;
  companionsLoading: boolean;
  bookings: Booking[];
  messages: ChatMessage[];
  reviews: Review[];
  payouts: PayoutRequest[];
  paymentRecords: PaymentRecord[];
  pendingPaymentRecords: PaymentRecord[];
  refunds: RefundRequest[];
  errorLogs: ErrorLogEntry[];
  reports: SafetyReport[];
  verifications: IdVerification[];
  sosAlerts: SosAlert[];
  cityAlerts: CityAlert[];
  notifiedCities: string[];
  bookmarkedIds: string[];
  toggleBookmark: (companionId: string, companionName?: string) => void;
  effectivePartnerStatus: KycSubmissionStatus;
  notifications: AppNotification[];
  unreadNotificationCount: number;
  markNotificationRead: (notificationId: string) => Promise<void>;
  markNotificationsRead: (notificationIds: string[]) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  deleteNotifications: (notificationIds: string[]) => void;
  undoDeleteNotifications: () => void;
  dismissUndoDelete: () => void;
  pendingDeleteUndo: { ids: string[]; count: number } | null;
  partnerStats: PartnerStats;
  myPayoutUpi: PartnerPayoutUpi | null;
  allPartnerPayouts: Record<string, PartnerPayoutUpi>;
  payoutUpiLock: { allowed: boolean; reason?: string };
  resolvedVerifiedName: string;
  savePartnerPayoutUpi: (upiId: string, holderName: string) => Promise<{ ok: boolean; error?: string }>;
  adminReviewPartnerUpi: (partnerUid: string, approve: boolean, reason?: string) => Promise<void>;
  adminUsers: UserProfile[];
  adminLiveLocations: LiveLocationDoc[];
  adminPresence: AdminPresence;
  adminSetUserBlocked: (userId: string, blocked: boolean) => Promise<void>;
  updateBookingTrackingStatus: (bookingId: string, status: TrackingMeetStatus) => Promise<void>;
  createTripShareLink: (
    booking: Booking,
    myLive?: LiveLocationDoc,
    venue?: { name: string; lat: number; lng: number }
  ) => Promise<string | null>;
  toasts: ToastMessage[];
  pushToast: (text: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
  signInGoogle: (role?: UserRole) => Promise<void>;
  loginEmail: (email: string, password: string) => Promise<void>;
  registerEmail: (name: string, email: string, password: string, role: UserRole) => Promise<void>;
  signOutUser: () => Promise<void>;
  switchRole: (role: UserRole) => Promise<void>;
  updateProfileInfo: (patch: Partial<UserProfile>) => Promise<void>;
  saveCompanionListing: (input: SavePartnerInput) => Promise<boolean>;
  togglePartnerAvailability: (isAvailable: boolean) => Promise<void>;
  updatePartnerHourlyRate: (hourlyRate: number) => Promise<boolean>;
  submitPartnerKyc: (input: SubmitPartnerKycInput) => Promise<boolean>;
  subscribeCityAlert: (city: string, email?: string) => Promise<void>;
  createBooking: (input: CreateBookingInput) => Promise<Booking | null>;
  updateBookingStatus: (bookingId: string, status: BookingStatus) => Promise<void>;
  cancelBookingWithRefund: (
    bookingId: string,
    reason: string,
    cancelledBy: 'customer' | 'partner'
  ) => Promise<{ ok: boolean; error?: string; refundAmount?: number }>;
  loadCompanionFullPhoto: (companionId: string) => Promise<string | null>;
  submitBookingPayment: (
    bookingId: string,
    utrNumber: string,
    screenshotFile: File | null
  ) => Promise<{ ok: boolean; error?: string; screenshotFailed?: boolean }>;
  recordVerifiedRazorpayPayment: (
    bookingId: string,
    orderId: string,
    paymentId: string
  ) => Promise<{ ok: boolean; error?: string }>;
  sendChatMessage: (bookingId: string, rawText: string) => Promise<{ wasFiltered: boolean; reasons: string[] }>;
  submitReview: (booking: Booking, rating: number, comment: string) => Promise<void>;
  requestPayout: (amount: number, upiId?: string) => Promise<void>;
  submitSafetyReport: (reportedUserId: string, reportedName: string, reason: string, details: string, bookingId?: string) => Promise<void>;
  blockUser: (userId: string, name: string) => void;
  submitIdVerification: (docType: IdVerification['docType'], file: File | null, fallbackName?: string) => Promise<void>;
  triggerSosAlert: (coords?: { latitude: number; longitude: number }, bookingId?: string) => Promise<SosAlert>;
  updateSosLocation: (alertId: string, payload: { latitude: number; longitude: number } | { denied: true }) => Promise<void>;
  adminApproveCompanion: (companionId: string, status: 'approved' | 'rejected', reason?: string) => Promise<void>;
  adminReviewPartnerKyc: (kycId: string, status: 'approved' | 'rejected', reason?: string) => Promise<void>;
  adminConfirmPayment: (bookingId: string, approve: boolean, reason?: string) => Promise<void>;
  adminUpdateRefund: (
    refundId: string,
    status: RefundStatus,
    options?: { refundUtr?: string; adminNote?: string; reverseWallet?: boolean }
  ) => Promise<boolean>;
  adminClearErrorLogs: () => Promise<void>;
  adminResolveReport: (reportId: string, status: SafetyReport['status']) => Promise<void>;
  adminProcessPayout: (payoutId: string, status: 'paid' | 'rejected', utrNumber?: string) => Promise<void>;
  adminReviewVerification: (verificationId: string, status: 'approved' | 'rejected', reason?: string) => Promise<void>;
  adminUpdateRateLimits: (minHourlyRate: number, maxHourlyRate: number) => Promise<void>;
  adminUpdatePaymentUpiId: (upiId: string, payeeName?: string) => Promise<boolean>;
  adminUpdateSosStatus: (alertId: string, status: 'acknowledged' | 'resolved', resolutionNote?: string) => Promise<void>;
}

const VeloPalContext = createContext<VeloPalContextValue | null>(null);

function mapCompanionDoc(id: string, data: Record<string, unknown>): CompanionProfile {
  const city = String(data.city || 'Chennai');
  const rawAge = typeof data.age === 'number' && data.age >= 18 && data.age <= 100 ? data.age : undefined;
  return {
    id,
    ownerId: String(data.ownerId || ''),
    name: String(data.name || ''),
    age: rawAge,
    city,
    district: String(data.district || getDistrictForCity(city)),
    area: String(data.area || ''),
    tagline: String(data.tagline || ''),
    bio: String(data.bio || ''),
    hourlyRate: Number(data.hourlyRate || 0),
    languages: Array.isArray(data.languages) ? (data.languages as string[]) : [],
    interests: Array.isArray(data.interests) ? (data.interests as string[]) : [],
    activities: Array.isArray(data.activities) ? (data.activities as string[]) : [],
    availabilityDays: Array.isArray(data.availabilityDays) ? (data.availabilityDays as string[]) : [],
    isAvailable: data.isAvailable !== false,
    photoUrl: typeof data.photoUrl === 'string' && data.photoUrl ? data.photoUrl : undefined,
    thumbnailUrl: typeof data.thumbnailUrl === 'string' && data.thumbnailUrl ? data.thumbnailUrl : undefined,
    hasFullPhotoDoc: Boolean(data.hasFullPhotoDoc),
    facePhoto: typeof data.facePhoto === 'string' && data.facePhoto ? data.facePhoto : undefined,
    facePhotoUpdatedAt: typeof data.facePhotoUpdatedAt === 'string' && data.facePhotoUpdatedAt ? data.facePhotoUpdatedAt : undefined,
    avatarGradient: 'from-violet-500 to-cyan-400',
    rating: Number(data.rating || 0),
    reviewCount: Number(data.reviewCount || 0),
    totalBookings: Number(data.totalBookings || 0),
    verified: Boolean(data.verified),
    verifiedName: typeof data.verifiedName === 'string' && data.verifiedName ? data.verifiedName : undefined,
    approvalStatus: (data.approvalStatus as CompanionProfile['approvalStatus']) || 'pending',
    rejectionReason: typeof data.rejectionReason === 'string' ? data.rejectionReason : undefined,
    responseTime: 'Usually replies fast',
  };
}

function mapBookingDoc(id: string, x: Record<string, unknown>): Booking {
  const city = String(x.companionCity || 'Chennai');
  const created = (x.createdAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() || new Date().toISOString();
  const updated = (x.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() || created;
  return {
    id,
    customerId: String(x.customerId || ''),
    customerName: String(x.customerName || 'Customer'),
    companionId: String(x.companionId || ''),
    companionOwnerId: String(x.companionOwnerId || ''),
    companionName: String(x.companionName || 'Partner'),
    companionCity: city,
    companionDistrict: String(x.companionDistrict || getDistrictForCity(city)),
    activity: String(x.activity || 'Coffee & Chat'),
    date: String(x.date || ''),
    timeSlot: String(x.timeSlot || ''),
    durationHours: Number(x.durationHours || 1),
    meetingPlace: String(x.meetingPlace || ''),
    hourlyRate: Number(x.hourlyRate || 0),
    totalAmount: Number(x.totalAmount || 0),
    commissionAmount: Number(x.commissionAmount || 0),
    companionPayout: Number(x.companionPayout || 0),
    status: (x.status as BookingStatus) || 'pending',
    paymentProvider: (x.paymentProvider as Booking['paymentProvider']) || 'upi_manual',
    paymentStatus: (x.paymentStatus as Booking['paymentStatus']) || 'unpaid',
    utrNumber: typeof x.utrNumber === 'string' && x.utrNumber ? x.utrNumber : undefined,
    paymentScreenshotUrl: typeof x.paymentScreenshotUrl === 'string' && x.paymentScreenshotUrl ? x.paymentScreenshotUrl : undefined,
    paymentRejectionReason: typeof x.paymentRejectionReason === 'string' && x.paymentRejectionReason ? x.paymentRejectionReason : undefined,
    paymentAttempts: typeof x.paymentAttempts === 'number' ? x.paymentAttempts : 0,
    cancelledBy: (x.cancelledBy as Booking['cancelledBy']) || undefined,
    cancellationReason: typeof x.cancellationReason === 'string' && x.cancellationReason ? x.cancellationReason : undefined,
    refundRequested: Boolean(x.refundRequested),
    payoutFrozen: Boolean(x.payoutFrozen),
    partnerUnavailableWarning: Boolean(x.partnerUnavailableWarning),
    platonicConfirmed: Boolean(x.platonicConfirmed),
    trackingStatus: (x.trackingStatus as TrackingMeetStatus) || undefined,
    meetStartedAt: typeof x.meetStartedAt === 'string' && x.meetStartedAt ? x.meetStartedAt : undefined,
    meetEndedAt: typeof x.meetEndedAt === 'string' && x.meetEndedAt ? x.meetEndedAt : undefined,
    tripShareToken: typeof x.tripShareToken === 'string' && x.tripShareToken ? x.tripShareToken : undefined,
    createdAt: created,
    updatedAt: updated,
  };
}

function mapKycDoc(id: string, x: Record<string, unknown>): PartnerKycSubmission {
  const created = (x.createdAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() || new Date().toISOString();
  const updated = (x.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() || created;
  return {
    id,
    userId: String(x.userId || ''),
    userName: String(x.userName || 'Partner'),
    userEmail: typeof x.userEmail === 'string' ? x.userEmail : undefined,
    docType: (x.docType as PartnerKycSubmission['docType']) || 'aadhaar',
    idProofUrl: typeof x.idProofUrl === 'string' && x.idProofUrl ? x.idProofUrl : undefined,
    idProofName: typeof x.idProofName === 'string' ? x.idProofName : undefined,
    addressProofUrl: typeof x.addressProofUrl === 'string' && x.addressProofUrl ? x.addressProofUrl : undefined,
    addressProofName: typeof x.addressProofName === 'string' ? x.addressProofName : undefined,
    selfieVideoUrl: typeof x.selfieVideoUrl === 'string' && x.selfieVideoUrl ? x.selfieVideoUrl : undefined,
    selfieVideoDurationSec: typeof x.selfieVideoDurationSec === 'number' ? x.selfieVideoDurationSec : undefined,
    selfieVideoUploadedAt: typeof x.selfieVideoUploadedAt === 'string' && x.selfieVideoUploadedAt ? x.selfieVideoUploadedAt : undefined,
    livenessCode: typeof x.livenessCode === 'string' && x.livenessCode ? x.livenessCode : undefined,
    livenessCodeId: typeof x.livenessCodeId === 'string' && x.livenessCodeId ? x.livenessCodeId : undefined,
    livenessCodeCreatedAt: typeof x.livenessCodeCreatedAt === 'string' && x.livenessCodeCreatedAt ? x.livenessCodeCreatedAt : undefined,
    livenessCodeExpiresAt: typeof x.livenessCodeExpiresAt === 'string' && x.livenessCodeExpiresAt ? x.livenessCodeExpiresAt : undefined,
    fullAddress: String(x.fullAddress || ''),
    district: String(x.district || ''),
    city: String(x.city || ''),
    pincode: String(x.pincode || ''),
    termsVersion: String(x.termsVersion || APP_CONFIG.termsVersion),
    termsAcceptedAt: String(x.termsAcceptedAt || created),
    verifiedName: typeof x.verifiedName === 'string' && x.verifiedName ? x.verifiedName : undefined,
    status: (x.status as PartnerKycSubmission['status']) || 'pending',
    rejectionReason: typeof x.rejectionReason === 'string' && x.rejectionReason ? x.rejectionReason : undefined,
    createdAt: created,
    updatedAt: updated,
  };
}

function mapLivenessCodeDoc(id: string, userId: string, x: Record<string, unknown>): PartnerLivenessCode {
  const created =
    (x.createdAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ||
    (typeof x.createdAt === 'string' ? x.createdAt : new Date().toISOString());
  const expires =
    (x.expiresAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ||
    (typeof x.expiresAt === 'string' ? x.expiresAt : created);
  const usedAt = (x.usedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.();
  return {
    id,
    userId,
    code: String(x.code || ''),
    createdAt: created,
    expiresAt: expires,
    used: Boolean(x.used),
    usedAt,
  };
}

function mapPayoutUpiDoc(x: Record<string, unknown>): PartnerPayoutUpi {
  const history = Array.isArray(x.history)
    ? (x.history as Array<{ oldValue?: string; newValue?: string; timestamp?: string }>)
        .map((h) => ({
          oldValue: String(h.oldValue || ''),
          newValue: String(h.newValue || ''),
          timestamp: String(h.timestamp || ''),
        }))
        .slice(0, 5)
    : [];
  const reviewedAt = (x.upiReviewedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.();
  return {
    upiId: String(x.upiId || ''),
    holderName: String(x.holderName || ''),
    updatedAt:
      (x.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ||
      new Date().toISOString(),
    history,
    nameMatch:
      x.nameMatch === 'match' || x.nameMatch === 'partial' || x.nameMatch === 'mismatch'
        ? x.nameMatch
        : undefined,
    nameMatchScore: typeof x.nameMatchScore === 'number' ? x.nameMatchScore : undefined,
    upiApprovalStatus:
      x.upiApprovalStatus === 'pending_review' ||
      x.upiApprovalStatus === 'approved' ||
      x.upiApprovalStatus === 'rejected'
        ? x.upiApprovalStatus
        : undefined,
    upiRejectionReason:
      typeof x.upiRejectionReason === 'string' && x.upiRejectionReason ? x.upiRejectionReason : undefined,
    upiReviewedUpiId:
      typeof x.upiReviewedUpiId === 'string' && x.upiReviewedUpiId ? x.upiReviewedUpiId : undefined,
    upiReviewedHolderName:
      typeof x.upiReviewedHolderName === 'string' && x.upiReviewedHolderName
        ? x.upiReviewedHolderName
        : undefined,
    upiReviewedAt: reviewedAt,
  };
}

function mapSosDoc(id: string, x: Record<string, unknown>): SosAlert {
  const created = (x.createdAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() || new Date().toISOString();
  const ack = (x.acknowledgedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.();
  const res = (x.resolvedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.();
  const locUpdated =
    (x.locationUpdatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ||
    (typeof x.locationUpdatedAt === 'string' ? x.locationUpdatedAt : undefined);
  const trail: SosTrailPoint[] = Array.isArray(x.trail)
    ? (x.trail as Array<{ lat?: unknown; lng?: unknown }>)
        .filter((pt) => typeof pt?.lat === 'number' && typeof pt?.lng === 'number')
        .map((pt) => ({ lat: pt.lat as number, lng: pt.lng as number }))
    : [];
  return {
    id,
    userId: String(x.userId || ''),
    userName: String(x.userName || 'VeloPal User'),
    userRole: x.userRole === 'companion' ? 'companion' : 'customer',
    userPhone: String(x.userPhone || ''),
    userPhotoUrl: typeof x.userPhotoUrl === 'string' && x.userPhotoUrl ? x.userPhotoUrl : undefined,
    userVerified: Boolean(x.userVerified),
    bookingId: typeof x.bookingId === 'string' && x.bookingId ? x.bookingId : undefined,
    contactName: String(x.contactName || 'Emergency Contact'),
    contactPhone: String(x.contactPhone || '112'),
    latitude: typeof x.latitude === 'number' ? x.latitude : undefined,
    longitude: typeof x.longitude === 'number' ? x.longitude : undefined,
    mapsUrl: typeof x.mapsUrl === 'string' && x.mapsUrl ? x.mapsUrl : undefined,
    locationUpdatedAt: locUpdated,
    locationDenied: Boolean(x.locationDenied),
    trail,
    resolutionNote: typeof x.resolutionNote === 'string' && x.resolutionNote ? x.resolutionNote : undefined,
    rateLimitFlagged: Boolean(x.rateLimitFlagged),
    botFlagged: Boolean(x.botFlagged),
    flaggedReason: typeof x.flaggedReason === 'string' && x.flaggedReason ? x.flaggedReason : undefined,
    status: (x.status as SosAlert['status']) || 'active',
    createdAt: created,
    acknowledgedAt: ack,
    resolvedAt: res,
  };
}

export function VeloPalProvider({ children }: { children: ReactNode }) {
  const prefs = useMemo(() => readPrefs(), []);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => prefs.theme ?? 'dark');
  const [reduceEffects, setReduceEffects] = useState<boolean>(() =>
    typeof prefs.reduceEffects === 'boolean' ? prefs.reduceEffects : isLowEndDevice()
  );
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [pendingOfflineCount, setPendingOfflineCount] = useState<number>(() => getOfflineQueue().length);
  const [firstRunDone, setFirstRunDone] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      return true;
    }
    try {
      return localStorage.getItem(FIRST_RUN_KEY) === '1' || Boolean(prefs.firstRunDone);
    } catch {
      return Boolean(prefs.firstRunDone);
    }
  });
  const [termsAccepted, setTermsAccepted] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('autostart') === '1') {
      return true;
    }
    return prefs.termsAccepted ?? false;
  });
  const [termsVersion, setTermsVersion] = useState<string | undefined>(prefs.termsVersion);
  const [termsAcceptedAt, setTermsAcceptedAt] = useState<string | undefined>(prefs.termsAcceptedAt);
  const [selectedCity, setSelectedCity] = useState<string>(() => prefs.selectedCity || 'Chennai');
  const [notifiedCities, setNotifiedCities] = useState<string[]>(() => prefs.notifiedCities ?? []);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>(() => prefs.bookmarkedIds ?? []);
  const [activeRole, setActiveRole] = useState<UserRole>(() =>
    prefs.activeRole === 'companion' ? 'companion' : 'customer'
  );

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile>(() => ({
    ...EMPTY_PROFILE,
    role: prefs.activeRole === 'companion' ? 'companion' : 'customer',
  }));
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>({
    minHourlyRate: APP_CONFIG.defaultRateLimits.minHourlyRate,
    maxHourlyRate: APP_CONFIG.defaultRateLimits.maxHourlyRate,
  });
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfig>({
    upiId: APP_CONFIG.upi.id,
    payeeName: APP_CONFIG.upi.payeeName,
  });
  const [paymentUpiLogs, setPaymentUpiLogs] = useState<PaymentUpiChangeLog[]>([]);

  const [companions, setCompanions] = useState<CompanionProfile[]>([]);
  const [myCompanionListing, setMyCompanionListing] = useState<CompanionProfile | null>(null);
  const [myPartnerKyc, setMyPartnerKyc] = useState<PartnerKycSubmission | null>(null);
  const [partnerKycList, setPartnerKycList] = useState<PartnerKycSubmission[]>([]);
  const [myLivenessCode, setMyLivenessCode] = useState<PartnerLivenessCode | null>(null);
  const [allLivenessCodes, setAllLivenessCodes] = useState<Record<string, PartnerLivenessCode>>({});
  const [companionsLoading, setCompanionsLoading] = useState(true);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [payouts, setPayouts] = useState<PayoutRequest[]>([]);
  const [paymentRecords, setPaymentRecords] = useState<PaymentRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRequest[]>([]);
  const [errorLogs, setErrorLogs] = useState<ErrorLogEntry[]>([]);
  const [reports, setReports] = useState<SafetyReport[]>([]);
  const [verifications, setVerifications] = useState<IdVerification[]>([]);
  const [sosAlerts, setSosAlerts] = useState<SosAlert[]>([]);
  const [cityAlerts, setCityAlerts] = useState<CityAlert[]>([]);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<Set<string>>(() => new Set());
  const [pendingDeleteUndo, setPendingDeleteUndo] = useState<{ ids: string[]; count: number } | null>(null);
  const pendingDeleteTimerRef = useRef<number | null>(null);
  const pendingUndoIdsRef = useRef<string[]>([]);
  const [myPayoutUpi, setMyPayoutUpi] = useState<PartnerPayoutUpi | null>(null);
  const [allPartnerPayouts, setAllPartnerPayouts] = useState<Record<string, PartnerPayoutUpi>>({});
  const [adminUsers, setAdminUsers] = useState<UserProfile[]>([]);
  const [adminLiveLocations, setAdminLiveLocations] = useState<LiveLocationDoc[]>([]);
  const [adminPresence, setAdminPresence] = useState<AdminPresence>({ online: false });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [authVersion, setAuthVersion] = useState(0);
  const [lastAuthErrorCode, setLastAuthErrorCode] = useState<string | null>(null);
  const [lastBookingError, setLastBookingError] = useState<string | null>(null);
  const lastBookingErrorRef = useRef<string | null>(null);
  const prevPartnerStatusRef = useRef<KycSubmissionStatus | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const setBookingError = useCallback((msg: string | null) => {
    lastBookingErrorRef.current = msg;
    setLastBookingError(msg);
  }, []);

  const getLastBookingError = useCallback(() => lastBookingErrorRef.current, []);
  const clearLastBookingError = useCallback(() => setBookingError(null), [setBookingError]);

  const authStatus = useMemo(
    () => evaluateAuthUser(firebaseUser, authReady),
    // authVersion forces re-evaluation after user.reload() mutates FirebaseUser in place
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [firebaseUser, authReady, authVersion]
  );

  const isAuthenticated = Boolean(firebaseUser && !firebaseUser.isAnonymous);
  const isAdmin = useMemo(() => {
    if (!firebaseUser) return false;
    return isStrictGoogleAdmin({
      email: firebaseUser.email,
      emailVerified: firebaseUser.emailVerified,
      providerIds: firebaseUser.providerData?.map((p) => p.providerId),
    });
  }, [firebaseUser]);

  // Single toast queue: newest always replaces active toast (no overlap)
  const pushToast = useCallback((text: string, tone: ToastMessage['tone'] = 'info') => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts([{ id, text, tone }]);
    toastTimerRef.current = window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
      toastTimerRef.current = null;
    }, 4200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    if (reduceEffects) root.classList.add('reduce-effects');
    else root.classList.remove('reduce-effects');
  }, [reduceEffects]);

  useEffect(() => {
    installGlobalErrorHandlers();
    const handleOnline = () => {
      setIsOnline(true);
      const q = getOfflineQueue();
      if (q.length > 0) {
        clearOfflineQueue();
        setPendingOfflineCount(0);
        pushToast(`Back online! Synced ${q.length} queued update${q.length === 1 ? '' : 's'}.`, 'success');
      }
    };
    const handleOffline = () => {
      setIsOnline(false);
      pushToast('You are offline. Changes will sync when reconnected.', 'warning');
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [pushToast]);

  useEffect(() => {
    try {
      const data: StoredPrefs = {
        theme,
        termsAccepted,
        termsVersion,
        termsAcceptedAt,
        selectedCity,
        notifiedCities,
        activeRole,
        bookmarkedIds,
        firstRunDone,
        reduceEffects,
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify(data));
      if (firstRunDone) localStorage.setItem(FIRST_RUN_KEY, '1');
      localStorage.removeItem('velopal_state_v1');
    } catch {
      // Ignore storage quota issues
    }
  }, [theme, termsAccepted, termsVersion, termsAcceptedAt, selectedCity, notifiedCities, activeRole, bookmarkedIds, firstRunDone, reduceEffects]);

  useEffect(() => {
    testConnection().catch(() => {});
  }, []);

  // Live listen to platform rate settings
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'settings', 'platform'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setPlatformSettings({
          minHourlyRate: Number(d.minHourlyRate || APP_CONFIG.defaultRateLimits.minHourlyRate),
          maxHourlyRate: Number(d.maxHourlyRate || APP_CONFIG.defaultRateLimits.maxHourlyRate),
        });
      },
      () => {}
    );
    return unsub;
  }, []);

  // Live listen to admin-configured Payment UPI ID (all customers always see latest UPI ID)
  useEffect(() => {
    const unsub = onSnapshot(
      doc(db, 'settings', 'payment'),
      (snap) => {
        if (!snap.exists()) return;
        const d = snap.data();
        setPaymentConfig({
          upiId: String(d.upiId || APP_CONFIG.upi.id),
          payeeName: String(d.payeeName || APP_CONFIG.upi.payeeName),
          updatedAt: d.updatedAt?.toDate?.()?.toISOString?.(),
          updatedBy: typeof d.updatedBy === 'string' ? d.updatedBy : undefined,
        });
      },
      () => {}
    );
    return unsub;
  }, []);

  // Admin-only listener for UPI ID change log
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setPaymentUpiLogs([]);
      return;
    }
    const q = query(collection(db, 'paymentUpiLogs'), limit(50));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list: PaymentUpiChangeLog[] = snap.docs
          .map((d) => {
            const x = d.data();
            return {
              id: d.id,
              oldValue: String(x.oldValue || ''),
              newValue: String(x.newValue || ''),
              changedBy: String(x.changedBy || ''),
              createdAt: x.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            };
          })
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setPaymentUpiLogs(list);
      },
      () => {}
    );
    return unsub;
  }, [authReady, isAdmin]);

  // Sync Firebase Auth state (user profile doc uses real-time onSnapshot below)
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      prevPartnerStatusRef.current = null;
      if (!user) {
        setProfile({ ...EMPTY_PROFILE, role: activeRole });
        setMyCompanionListing(null);
        setMyPartnerKyc(null);
        setPartnerKycList([]);
        setBookings([]);
        setMessages([]);
        setPayouts([]);
        setReports([]);
        setVerifications([]);
        setSosAlerts([]);
        setCityAlerts([]);
        setNotifications([]);
        setAuthReady(true);
        return;
      }

      const adminCheck = isStrictGoogleAdmin({
        email: user.email,
        emailVerified: user.emailVerified,
        providerIds: user.providerData?.map((p) => p.providerId),
      });

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const fresh: UserProfile = {
            uid: user.uid,
            displayName: (user.displayName || user.email?.split('@')[0] || 'VeloPal Member').slice(0, 80),
            email: user.email || undefined,
            phone: '',
            role: activeRole,
            city: 'Chennai',
            district: 'Chennai',
            area: '',
            photoUrl: user.photoURL || undefined,
            idVerificationStatus: 'none',
            partnerStatus: 'not_submitted',
            platonicTermsAccepted: true,
            ageConfirmed: true,
            isAdmin: adminCheck,
            blockedUserIds: [],
          };
          setProfile(fresh);
          if (user.emailVerified || isGoogleSignIn(user)) {
            await setDoc(userRef, {
              uid: user.uid,
              displayName: fresh.displayName,
              email: fresh.email || '',
              phone: '',
              role: activeRole,
              city: 'Chennai',
              district: 'Chennai',
              area: '',
              photoUrl: fresh.photoUrl || '',
              idVerificationStatus: 'none',
              partnerStatus: 'not_submitted',
              platonicTermsAccepted: true,
              ageConfirmed: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      } catch (err) {
        console.warn('Could not initialize user profile:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [activeRole]);

  // Real-time listener on own users/{uid} document so partnerStatus unlocks/locks immediately
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const adminCheck = isStrictGoogleAdmin({
      email: firebaseUser.email,
      emailVerified: firebaseUser.emailVerified,
      providerIds: firebaseUser.providerData?.map((p) => p.providerId),
    });
    const unsub = onSnapshot(
      doc(db, 'users', firebaseUser.uid),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data();
        const city = String(data.city || 'Chennai');
        const ver = typeof data.termsVersion === 'string' ? data.termsVersion : undefined;
        const accAt = typeof data.termsAcceptedAt === 'string' ? data.termsAcceptedAt : undefined;
        const rawPartnerStatus = data.partnerStatus as KycSubmissionStatus | undefined;
        const legacyIdStatus = (data.idVerificationStatus as UserProfile['idVerificationStatus']) || 'none';
        const resolvedPartnerStatus: KycSubmissionStatus =
          rawPartnerStatus === 'approved' ||
          rawPartnerStatus === 'pending' ||
          rawPartnerStatus === 'rejected' ||
          rawPartnerStatus === 'not_submitted'
            ? rawPartnerStatus
            : legacyIdStatus === 'verified'
              ? 'approved'
              : legacyIdStatus === 'pending'
                ? 'pending'
                : legacyIdStatus === 'rejected'
                  ? 'rejected'
                  : 'not_submitted';
        if (ver) setTermsVersion(ver);
        if (accAt) setTermsAcceptedAt(accAt);
        const persistedRole: UserRole =
          prefs.activeRole === 'companion' || prefs.activeRole === 'customer'
            ? activeRole
            : data.role === 'companion'
              ? 'companion'
              : 'customer';
        setProfile({
          uid: firebaseUser.uid,
          displayName: String(data.displayName || firebaseUser.displayName || 'VeloPal Member'),
          email: firebaseUser.email || undefined,
          phone: String(data.phone || ''),
          role: persistedRole,
          city,
          district: String(data.district || getDistrictForCity(city)),
          area: String(data.area || ''),
          photoUrl: String(data.photoUrl || firebaseUser.photoURL || '') || undefined,
          emergencyContactName: String(data.emergencyContactName || ''),
          emergencyContactPhone: String(data.emergencyContactPhone || ''),
          upiId: String(data.upiId || ''),
          idVerificationStatus: legacyIdStatus,
          partnerStatus: resolvedPartnerStatus,
          verifiedName: typeof data.verifiedName === 'string' && data.verifiedName ? data.verifiedName : undefined,
          partnerRejectionReason:
            typeof data.partnerRejectionReason === 'string' ? data.partnerRejectionReason : undefined,
          partnerSubmittedAt:
            typeof data.partnerSubmittedAt === 'string' ? data.partnerSubmittedAt : undefined,
          platonicTermsAccepted: Boolean(data.platonicTermsAccepted),
          termsVersion: ver,
          termsAcceptedAt: accAt,
          ageConfirmed: Boolean(data.ageConfirmed),
          isAdmin: adminCheck,
          blockedUserIds: [],
        });
      },
      () => {}
    );
    return unsub;
  }, [authReady, firebaseUser, activeRole, prefs.activeRole]);

  // LIVE approved companions listener
  useEffect(() => {
    setCompanionsLoading(true);
    const q = isAdmin
      ? query(collection(db, 'companions'), limit(100))
      : query(collection(db, 'companions'), where('approvalStatus', '==', 'approved'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setCompanions(snap.docs.map((d) => mapCompanionDoc(d.id, d.data() as Record<string, unknown>)));
        setCompanionsLoading(false);
      },
      () => setCompanionsLoading(false)
    );
    return unsub;
  }, [isAdmin]);

  const uid = firebaseUser?.uid;

  // Live listener for own companion listing
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'companions', `comp_${uid}`),
      (snap) => {
        setMyCompanionListing(snap.exists() ? mapCompanionDoc(snap.id, snap.data() as Record<string, unknown>) : null);
      },
      () => {}
    );
    return unsub;
  }, [authReady, uid]);

  // Live listener for own Partner KYC submission
  useEffect(() => {
    if (!authReady || !uid) return;
    const unsub = onSnapshot(
      doc(db, 'partnerKyc', `kyc_${uid}`),
      (snap) => {
        setMyPartnerKyc(snap.exists() ? mapKycDoc(snap.id, snap.data() as Record<string, unknown>) : null);
      },
      () => {}
    );
    return unsub;
  }, [authReady, uid]);

  // Admin listener for all Partner KYC submissions
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setPartnerKycList([]);
      return;
    }
    const q = query(collection(db, 'partnerKyc'), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs
          .map((d) => mapKycDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
        setPartnerKycList(items);
      },
      () => {}
    );
    return unsub;
  }, [authReady, isAdmin]);

  // Live listener for own liveness codes at verifications/{uid}/codes/{codeId}
  useEffect(() => {
    if (!authReady || !uid) {
      setMyLivenessCode(null);
      return;
    }
    const unsub = onSnapshot(
      query(collection(db, 'verifications', uid, 'codes'), limit(15)),
      (snap) => {
        if (snap.empty) {
          setMyLivenessCode(null);
          return;
        }
        const docs = snap.docs
          .map((d) => mapLivenessCodeDoc(d.id, uid, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setMyLivenessCode(docs[0] || null);
      },
      () => {}
    );
    return unsub;
  }, [authReady, uid]);

  // Admin-only listener for ALL liveness codes via collectionGroup('codes')
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAllLivenessCodes({});
      return;
    }
    const unsub = onSnapshot(
      query(collectionGroup(db, 'codes'), limit(200)),
      (snap) => {
        const next: Record<string, PartnerLivenessCode> = {};
        for (const d of snap.docs) {
          const ownerUid = d.ref.parent.parent?.id || '';
          if (!ownerUid) continue;
          const mapped = mapLivenessCodeDoc(d.id, ownerUid, d.data() as Record<string, unknown>);
          // Index by exact codeId AND keep latest per ownerUid
          next[`${ownerUid}:${d.id}`] = mapped;
          const prevLatest = next[ownerUid];
          if (!prevLatest || mapped.createdAt.localeCompare(prevLatest.createdAt) >= 0) {
            next[ownerUid] = mapped;
          }
        }
        setAllLivenessCodes(next);
      },
      () => {}
    );
    return unsub;
  }, [authReady, isAdmin]);

  // Live listener for bookings
  useEffect(() => {
    if (!authReady || !uid) return;
    if (isAdmin) {
      return onSnapshot(
        query(collection(db, 'bookings'), limit(100)),
        (snap) => {
          setBookings(
            snap.docs
              .map((d) => mapBookingDoc(d.id, d.data() as Record<string, unknown>))
              .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          );
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'bookings')
      );
    }

    let custDocs: Booking[] = [];
    let partDocs: Booking[] = [];
    const mergeAndSet = () => {
      const map = new Map<string, Booking>();
      for (const b of custDocs) map.set(b.id, b);
      for (const b of partDocs) map.set(b.id, b);
      setBookings(Array.from(map.values()).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    };
    const u1 = onSnapshot(
      query(collection(db, 'bookings'), where('customerId', '==', uid), limit(50)),
      (snap) => {
        custDocs = snap.docs.map((d) => mapBookingDoc(d.id, d.data() as Record<string, unknown>));
        mergeAndSet();
      },
      () => {}
    );
    const u2 = onSnapshot(
      query(collection(db, 'bookings'), where('companionOwnerId', '==', uid), limit(50)),
      (snap) => {
        partDocs = snap.docs.map((d) => mapBookingDoc(d.id, d.data() as Record<string, unknown>));
        mergeAndSet();
      },
      () => {}
    );
    return () => {
      u1();
      u2();
    };
  }, [authReady, uid, isAdmin]);

  // Live listener for public reviews
  useEffect(() => {
    const q = query(collection(db, 'reviews'), where('rating', '>=', 1), limit(100));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setReviews(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              bookingId: String(x.bookingId || ''),
              authorId: String(x.authorId || ''),
              authorName: String(x.authorName || ''),
              targetUserId: String(x.targetUserId || ''),
              companionId: typeof x.companionId === 'string' ? x.companionId : undefined,
              rating: Number(x.rating || 5),
              comment: String(x.comment || ''),
              direction: (x.direction as Review['direction']) || 'customer_to_companion',
              createdAt: x.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            };
          })
        );
      },
      () => {}
    );
    return unsub;
  }, []);

  // Live listener for payouts, reports, verifications, cityAlerts, and sos_alerts
  useEffect(() => {
    if (!authReady || !uid) return;

    const uPayouts = onSnapshot(
      isAdmin
        ? query(collection(db, 'payouts'), limit(100))
        : query(collection(db, 'payouts'), where('companionOwnerId', '==', uid), limit(50)),
      (snap) => {
        setPayouts(
          snap.docs
            .map((d) => {
              const x = d.data();
              return {
                id: d.id,
                companionOwnerId: String(x.companionOwnerId || ''),
                companionName: String(x.companionName || ''),
                upiId: String(x.upiId || ''),
                amount: Number(x.amount || 0),
                status: (x.status as PayoutRequest['status']) || 'requested',
                utrNumber: typeof x.utrNumber === 'string' && x.utrNumber ? x.utrNumber : undefined,
                paidAt: (x.paidAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() || (typeof x.paidAt === 'string' ? x.paidAt : undefined),
                createdAt: x.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
                updatedAt: x.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
              };
            })
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        );
      },
      () => {}
    );

    const uReports = onSnapshot(
      isAdmin
        ? query(collection(db, 'reports'), limit(100))
        : query(collection(db, 'reports'), where('reporterId', '==', uid), limit(50)),
      (snap) => {
        setReports(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              reporterId: String(x.reporterId || ''),
              reportedUserId: String(x.reportedUserId || ''),
              reportedName: String(x.reportedName || ''),
              reason: String(x.reason || ''),
              details: String(x.details || ''),
              status: (x.status as SafetyReport['status']) || 'open',
              createdAt: x.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
              updatedAt: x.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            };
          })
        );
      },
      () => {}
    );

    const uVer = onSnapshot(
      isAdmin
        ? query(collection(db, 'verifications'), limit(100))
        : query(collection(db, 'verifications'), where('userId', '==', uid), limit(20)),
      (snap) => {
        setVerifications(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              userId: String(x.userId || ''),
              userName: String(x.userName || ''),
              docType: (x.docType as IdVerification['docType']) || 'aadhaar',
              fileName: String(x.fileName || ''),
              fileUrl: typeof x.fileUrl === 'string' ? x.fileUrl : undefined,
              status: (x.status as IdVerification['status']) || 'pending',
              rejectionReason: typeof x.rejectionReason === 'string' ? x.rejectionReason : undefined,
              createdAt: x.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
              updatedAt: x.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            };
          })
        );
      },
      () => {}
    );

    const uAlerts = onSnapshot(
      isAdmin
        ? query(collection(db, 'cityAlerts'), limit(100))
        : query(collection(db, 'cityAlerts'), where('userId', '==', uid), limit(30)),
      (snap) => {
        setCityAlerts(
          snap.docs.map((d) => {
            const x = d.data();
            return {
              id: d.id,
              userId: String(x.userId || ''),
              email: typeof x.email === 'string' ? x.email : undefined,
              city: String(x.city || ''),
              district: String(x.district || ''),
              createdAt: x.createdAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
            };
          })
        );
      },
      () => {}
    );

    // Live sos_alerts listener for admin full-screen siren banner
    const uSos = onSnapshot(
      isAdmin
        ? query(collection(db, 'sos_alerts'), limit(100))
        : query(collection(db, 'sos_alerts'), where('userId', '==', uid), limit(20)),
      (snap) => {
        setSosAlerts(
          snap.docs
            .map((d) => mapSosDoc(d.id, d.data() as Record<string, unknown>))
            .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        );
      },
      () => {}
    );

    // Live in-app notifications listener (personal + shared admin queue for admin)
    let personalNotifs: AppNotification[] = [];
    let adminQueueNotifs: AppNotification[] = [];
    const mapNotif = (d: { id: string; data: () => Record<string, unknown> }): AppNotification => {
      const x = d.data();
      const createdRaw = x.createdAt as { toDate?: () => Date } | undefined;
      return {
        id: d.id,
        userId: String(x.userId || ''),
        title: String(x.title || ''),
        message: String(x.message || ''),
        type: (x.type as AppNotification['type']) || 'info',
        reason: typeof x.reason === 'string' && x.reason ? x.reason : undefined,
        read: Boolean(x.read),
        createdAt: createdRaw?.toDate?.()?.toISOString?.() || new Date().toISOString(),
      };
    };
    const mergeNotifs = () => {
      const byId = new Map<string, AppNotification>();
      for (const n of personalNotifs) byId.set(n.id, n);
      for (const n of adminQueueNotifs) byId.set(n.id, n);
      setNotifications(
        Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      );
    };

    const uNotifs = onSnapshot(
      query(collection(db, 'notifications'), where('userId', '==', uid), limit(50)),
      (snap) => {
        personalNotifs = snap.docs.map((d) => mapNotif(d));
        mergeNotifs();
      },
      () => {}
    );

    const uAdminNotifs = isAdmin
      ? onSnapshot(
          query(collection(db, 'notifications'), where('userId', '==', 'admin'), limit(50)),
          (snap) => {
            adminQueueNotifs = snap.docs.map((d) => mapNotif(d));
            mergeNotifs();
          },
          () => {}
        )
      : () => {};

    return () => {
      uPayouts();
      uReports();
      uVer();
      uAlerts();
      uSos();
      uNotifs();
      uAdminNotifs();
    };
  }, [authReady, uid, isAdmin]);

  // Real-time listener for own private Payout UPI doc at partners/{uid}/payout/default
  useEffect(() => {
    if (!authReady || !uid) {
      setMyPayoutUpi(null);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'partners', uid, 'payout', 'default'),
      (snap) => {
        if (!snap.exists()) {
          setMyPayoutUpi(null);
          return;
        }
        const x = snap.data() as Record<string, unknown>;
        setMyPayoutUpi(mapPayoutUpiDoc(x));
      },
      () => {}
    );
    return unsub;
  }, [authReady, uid]);

  // Signed-in users listen to admin online presence for SOS fallback ("Call 112 for immediate help")
  useEffect(() => {
    if (!authReady || !uid) {
      setAdminPresence({ online: false });
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'settings', 'adminPresence'),
      (snap) => {
        if (!snap.exists()) {
          setAdminPresence({ online: false });
          return;
        }
        const d = snap.data();
        const lastSeenAt = (d.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.();
        setAdminPresence({
          online: Boolean(d.online),
          lastSeenAt,
        });
      },
      () => {}
    );
    return unsub;
  }, [authReady, uid]);

  // Admin online heartbeat every 45 seconds when tab is visible
  useEffect(() => {
    if (!authReady || !isAdmin) return;
    const writeHeartbeat = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setDoc(doc(db, 'settings', 'adminPresence'), {
        online: true,
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    };
    writeHeartbeat();
    const interval = window.setInterval(writeHeartbeat, 45_000);
    const onVis = () => {
      if (document.visibilityState === 'visible') writeHeartbeat();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [authReady, isAdmin]);

  // Admin-only listeners for all users, payout configs (collectionGroup), and live tracking locations (Active Meets)
  useEffect(() => {
    if (!authReady || !isAdmin) {
      setAdminUsers([]);
      setAdminLiveLocations([]);
      setAllPartnerPayouts({});
      setPaymentRecords([]);
      return;
    }

    // Real-time listeners for payments: dedicated pending_verification queue + reviewed history
    let pendingPayDocs: PaymentRecord[] = [];
    let reviewedPayDocs: PaymentRecord[] = [];
    const mapPayDoc = (d: { id: string; data: () => Record<string, unknown> }): PaymentRecord => {
      const x = d.data();
      const subRaw = x.submittedAt as { toDate?: () => Date } | undefined;
      const revRaw = x.reviewedAt as { toDate?: () => Date } | undefined;
      return {
        bookingId: String(x.bookingId || d.id),
        customerId: String(x.customerId || ''),
        customerName: String(x.customerName || 'Customer'),
        customerPhone: String(x.customerPhone || ''),
        partnerId: String(x.partnerId || ''),
        partnerOwnerId: String(x.partnerOwnerId || ''),
        partnerName: String(x.partnerName || 'Partner'),
        bookingDate: String(x.bookingDate || ''),
        bookingTimeSlot: String(x.bookingTimeSlot || ''),
        amount: Number(x.amount || 0),
        platformFee: Number(x.platformFee || 0),
        partnerEarning: Number(x.partnerEarning || 0),
        utr: String(x.utr || ''),
        screenshotRef: String(x.screenshotRef || ''),
        screenshotMimeType:
          typeof x.screenshotMimeType === 'string' && x.screenshotMimeType
            ? x.screenshotMimeType
            : undefined,
        status: (x.status as PaymentRecord['status']) || 'pending_verification',
        rejectionReason:
          typeof x.rejectionReason === 'string' && x.rejectionReason
            ? x.rejectionReason
            : undefined,
        submittedAt: subRaw?.toDate?.()?.toISOString?.() || new Date().toISOString(),
        reviewedAt: revRaw?.toDate?.()?.toISOString?.(),
        reviewedBy: typeof x.reviewedBy === 'string' && x.reviewedBy ? x.reviewedBy : undefined,
      };
    };
    const mergePayments = () => {
      const byId = new Map<string, PaymentRecord>();
      for (const p of reviewedPayDocs) byId.set(p.bookingId, p);
      for (const p of pendingPayDocs) byId.set(p.bookingId, p);
      setPaymentRecords(
        Array.from(byId.values()).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt))
      );
    };

    const uPendingPayments = onSnapshot(
      query(
        collection(db, 'payments'),
        where('status', '==', 'pending_verification'),
        limit(100)
      ),
      (snap) => {
        pendingPayDocs = snap.docs.map((d) => mapPayDoc(d));
        mergePayments();
      },
      () => {}
    );

    const uReviewedPayments = onSnapshot(
      query(
        collection(db, 'payments'),
        where('status', 'in', ['approved', 'rejected']),
        limit(150)
      ),
      (snap) => {
        reviewedPayDocs = snap.docs.map((d) => mapPayDoc(d));
        mergePayments();
      },
      () => {}
    );

    const uUsers = onSnapshot(
      query(collection(db, 'users'), limit(200)),
      (snap) => {
        const list: UserProfile[] = snap.docs.map((d) => {
          const x = d.data();
          const city = String(x.city || 'Chennai');
          return {
            uid: d.id,
            displayName: String(x.displayName || 'VeloPal User'),
            email: typeof x.email === 'string' ? x.email : undefined,
            phone: String(x.phone || ''),
            role: x.role === 'companion' ? 'companion' : 'customer',
            city,
            district: String(x.district || getDistrictForCity(city)),
            area: String(x.area || ''),
            photoUrl: typeof x.photoUrl === 'string' && x.photoUrl ? x.photoUrl : undefined,
            idVerificationStatus: (x.idVerificationStatus as UserProfile['idVerificationStatus']) || 'none',
            partnerStatus: (x.partnerStatus as KycSubmissionStatus) || 'not_submitted',
            verifiedName: typeof x.verifiedName === 'string' && x.verifiedName ? x.verifiedName : undefined,
            platonicTermsAccepted: Boolean(x.platonicTermsAccepted),
            ageConfirmed: Boolean(x.ageConfirmed),
            isBlocked: Boolean(x.isBlocked || x.blocked),
            blocked: Boolean(x.blocked || x.isBlocked),
          };
        });
        setAdminUsers(list);
      },
      () => {}
    );

    const uPayoutConfigs = onSnapshot(
      query(collectionGroup(db, 'payout'), limit(200)),
      (snap) => {
        const next: Record<string, PartnerPayoutUpi> = {};
        for (const d of snap.docs) {
          const partnerUid = d.ref.parent.parent?.id || '';
          if (!partnerUid) continue;
          next[partnerUid] = mapPayoutUpiDoc(d.data() as Record<string, unknown>);
        }
        setAllPartnerPayouts(next);
      },
      () => {}
    );

    const uLive = onSnapshot(
      query(collectionGroup(db, 'live'), limit(200)),
      (snap) => {
        const list: LiveLocationDoc[] = snap.docs.map((d) => {
          const x = d.data();
          const bookingId = String(x.bookingId || d.ref.parent.parent?.id || '');
          return {
            uid: d.id,
            bookingId,
            role: x.role === 'companion' ? 'companion' : 'customer',
            displayName: String(x.displayName || 'User'),
            photoUrl: typeof x.photoUrl === 'string' && x.photoUrl ? x.photoUrl : undefined,
            lat: Number(x.lat || 0),
            lng: Number(x.lng || 0),
            accuracy: Number(x.accuracy || 0),
            speed: typeof x.speed === 'number' ? x.speed : null,
            status: (x.status as TrackingMeetStatus) || undefined,
            updatedAt:
              (x.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ||
              new Date().toISOString(),
          };
        });
        setAdminLiveLocations(list);
      },
      () => {}
    );

    const uRefunds = onSnapshot(
      query(collection(db, 'refunds'), limit(150)),
      (snap) => {
        trackFirestoreOp('read', Math.max(1, snap.docs.length));
        const list: RefundRequest[] = snap.docs.map((d) => {
          const x = d.data();
          const c = (x.createdAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() || new Date().toISOString();
          const u = (x.updatedAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() || c;
          return {
            id: d.id,
            bookingId: String(x.bookingId || ''),
            customerId: String(x.customerId || ''),
            customerName: String(x.customerName || 'Customer'),
            partnerOwnerId: String(x.partnerOwnerId || ''),
            partnerName: String(x.partnerName || 'Partner'),
            requestedBy: (x.requestedBy as RefundRequest['requestedBy']) || 'customer',
            amount: Number(x.amount || 0),
            refundPercent: Number(x.refundPercent || 0),
            reason: String(x.reason || ''),
            status: (x.status as RefundStatus) || 'requested',
            refundUtr: typeof x.refundUtr === 'string' && x.refundUtr ? x.refundUtr : undefined,
            walletReversed: Boolean(x.walletReversed),
            adminNote: typeof x.adminNote === 'string' && x.adminNote ? x.adminNote : undefined,
            createdAt: c,
            updatedAt: u,
          };
        });
        setRefunds(list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      },
      () => {}
    );

    const uErrorLogs = onSnapshot(
      query(collection(db, 'error_logs'), limit(100)),
      (snap) => {
        const list: ErrorLogEntry[] = snap.docs.map((d) => {
          const x = d.data();
          return {
            id: d.id,
            source: (x.source as ErrorLogEntry['source']) || 'app',
            severity: x.severity === 'warning' ? 'warning' : 'error',
            message: String(x.message || 'Unknown error'),
            route: String(x.route || '/'),
            appVersion: String(x.appVersion || APP_CONFIG.version),
            createdAt:
              (x.createdAt as { toDate?: () => Date } | undefined)?.toDate?.()?.toISOString?.() ||
              new Date().toISOString(),
          };
        });
        setErrorLogs(list.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      },
      () => {}
    );

    return () => {
      uPendingPayments();
      uReviewedPayments();
      uUsers();
      uPayoutConfigs();
      uLive();
      uRefunds();
      uErrorLogs();
    };
  }, [authReady, isAdmin]);

  const effectivePartnerStatus = useMemo(
    () => getEffectivePartnerStatus(profile.partnerStatus, myPartnerKyc?.status),
    [profile.partnerStatus, myPartnerKyc?.status]
  );

  const resolvedVerifiedName = useMemo(() => {
    if (profile.verifiedName) return profile.verifiedName;
    if (myPartnerKyc?.verifiedName) return myPartnerKyc.verifiedName;
    if (myCompanionListing?.verifiedName) return myCompanionListing.verifiedName;
    if (effectivePartnerStatus === 'approved' && myPartnerKyc?.userName) {
      return myPartnerKyc.userName;
    }
    return '';
  }, [profile.verifiedName, myPartnerKyc?.verifiedName, myPartnerKyc?.userName, myCompanionListing?.verifiedName, effectivePartnerStatus]);

  // Real-time transition toast when admin approves or revokes partner verification
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const prev = prevPartnerStatusRef.current;
    prevPartnerStatusRef.current = effectivePartnerStatus;
    if (prev === null) return;
    if (prev !== 'approved' && effectivePartnerStatus === 'approved') {
      pushToast('Your verification is approved. Partner features are unlocked.', 'success');
    } else if (prev === 'approved' && effectivePartnerStatus === 'rejected') {
      pushToast('Partner approval was revoked. Partner features are locked.', 'warning');
    }
  }, [authReady, firebaseUser, effectivePartnerStatus, pushToast]);

  const visibleNotifications = useMemo(
    () => notifications.filter((n) => !pendingDeleteIds.has(n.id)),
    [notifications, pendingDeleteIds]
  );

  const activeAdminSosCount = useMemo(
    () => (isAdmin ? sosAlerts.filter((s) => s.status === 'active').length : 0),
    [isAdmin, sosAlerts]
  );

  const unreadNotificationCount = useMemo(
    () => visibleNotifications.filter((n) => !n.read).length + activeAdminSosCount,
    [visibleNotifications, activeAdminSosCount]
  );

  const toggleBookmark = useCallback(
    (companionId: string, companionName?: string) => {
      setBookmarkedIds((prev) => {
        const exists = prev.includes(companionId);
        const next = exists ? prev.filter((id) => id !== companionId) : [...prev, companionId];
        pushToast(
          exists
            ? `Removed${companionName ? ` ${companionName}` : ''} from favorites.`
            : `Saved${companionName ? ` ${companionName}` : ''} to favorites.`,
          exists ? 'info' : 'success'
        );
        return next;
      });
    },
    [pushToast]
  );

  const markNotificationRead = useCallback(async (notificationId: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, read: true } : n))
    );
    if (!firebaseUser) return;
    try {
      await updateDoc(doc(db, 'notifications', notificationId), { read: true });
    } catch {
      // Non-fatal
    }
  }, [firebaseUser]);

  const markNotificationsRead = useCallback(
    async (notificationIds: string[]) => {
      const targetSet = new Set(notificationIds);
      if (targetSet.size === 0) return;
      const toMark = visibleNotifications.filter((n) => targetSet.has(n.id) && !n.read);
      setNotifications((prev) =>
        prev.map((n) => (targetSet.has(n.id) ? { ...n, read: true } : n))
      );
      if (!firebaseUser || toMark.length === 0) return;
      await Promise.all(
        toMark.map((n) =>
          updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {})
        )
      );
    },
    [firebaseUser, visibleNotifications]
  );

  const markAllNotificationsRead = useCallback(async () => {
    const unread = visibleNotifications.filter((n) => !n.read);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    if (!firebaseUser || unread.length === 0) return;
    await Promise.all(
      unread.map((n) =>
        updateDoc(doc(db, 'notifications', n.id), { read: true }).catch(() => {})
      )
    );
  }, [firebaseUser, visibleNotifications]);

  const commitNotificationDeletes = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      if (firebaseUser) {
        await Promise.all(
          ids.map((id) => deleteDoc(doc(db, 'notifications', id)).catch(() => {}))
        );
      } else {
        setNotifications((prev) => prev.filter((n) => !ids.includes(n.id)));
      }
      setPendingDeleteIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) next.delete(id);
        return next;
      });
    },
    [firebaseUser]
  );

  const deleteNotifications = useCallback(
    (notificationIds: string[]) => {
      const cleanIds = Array.from(new Set(notificationIds.filter(Boolean)));
      if (cleanIds.length === 0) return;

      // Flush any previously queued deletion before starting a new 5s undo window
      if (pendingDeleteTimerRef.current !== null) {
        window.clearTimeout(pendingDeleteTimerRef.current);
        pendingDeleteTimerRef.current = null;
        const previousIds = pendingUndoIdsRef.current;
        pendingUndoIdsRef.current = [];
        void commitNotificationDeletes(previousIds);
      }

      pendingUndoIdsRef.current = cleanIds;
      setPendingDeleteIds((prev) => {
        const next = new Set(prev);
        for (const id of cleanIds) next.add(id);
        return next;
      });
      setPendingDeleteUndo({ ids: cleanIds, count: cleanIds.length });

      pendingDeleteTimerRef.current = window.setTimeout(() => {
        pendingDeleteTimerRef.current = null;
        const toCommit = pendingUndoIdsRef.current;
        pendingUndoIdsRef.current = [];
        setPendingDeleteUndo(null);
        void commitNotificationDeletes(toCommit);
      }, 5000);
    },
    [commitNotificationDeletes]
  );

  const undoDeleteNotifications = useCallback(() => {
    if (pendingDeleteTimerRef.current !== null) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    const restored = pendingUndoIdsRef.current;
    pendingUndoIdsRef.current = [];
    setPendingDeleteUndo(null);
    if (restored.length > 0) {
      setPendingDeleteIds((prev) => {
        const next = new Set(prev);
        for (const id of restored) next.delete(id);
        return next;
      });
    }
  }, []);

  const dismissUndoDelete = useCallback(() => {
    if (pendingDeleteTimerRef.current !== null) {
      window.clearTimeout(pendingDeleteTimerRef.current);
      pendingDeleteTimerRef.current = null;
    }
    const toCommit = pendingUndoIdsRef.current;
    pendingUndoIdsRef.current = [];
    setPendingDeleteUndo(null);
    void commitNotificationDeletes(toCommit);
  }, [commitNotificationDeletes]);

  useEffect(() => {
    const flushPending = () => {
      if (pendingUndoIdsRef.current.length > 0) {
        const toCommit = pendingUndoIdsRef.current;
        pendingUndoIdsRef.current = [];
        void commitNotificationDeletes(toCommit);
      }
    };
    window.addEventListener('pagehide', flushPending);
    return () => {
      window.removeEventListener('pagehide', flushPending);
    };
  }, [commitNotificationDeletes]);

  const partnerStats = useMemo(
    () => calculatePartnerStats(profile.uid, bookings, payouts, reviews),
    [profile.uid, bookings, payouts, reviews]
  );

  const payoutUpiLock = useMemo(
    () => canChangePayoutUpi(payouts, profile.uid),
    [payouts, profile.uid]
  );

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const toggleReduceEffects = useCallback(() => {
    setReduceEffects((prev) => {
      const next = !prev;
      pushToast(next ? 'Reduced effects enabled for smoother scrolling.' : 'Full liquid glass effects enabled!', 'info');
      return next;
    });
  }, [pushToast]);

  const completeFirstRun = useCallback(() => {
    setFirstRunDone(true);
    try {
      localStorage.setItem(FIRST_RUN_KEY, '1');
    } catch {
      // ignore
    }
  }, []);

  const acceptTermsAndAge = useCallback(() => {
    const nowIso = new Date().toISOString();
    setTermsAccepted(true);
    setTermsVersion(APP_CONFIG.termsVersion);
    setTermsAcceptedAt(nowIso);
    pushToast('Welcome to VeloPal Tamil Nadu. Strictly platonic & public meetings only.', 'success');
  }, [pushToast]);

  const recordTermsAcceptance = useCallback(
    async (version = APP_CONFIG.termsVersion): Promise<string> => {
      const nowIso = new Date().toISOString();
      setTermsAccepted(true);
      setTermsVersion(version);
      setTermsAcceptedAt(nowIso);
      setProfile((prev) => ({
        ...prev,
        platonicTermsAccepted: true,
        ageConfirmed: true,
        termsVersion: version,
        termsAcceptedAt: nowIso,
      }));
      if (firebaseUser?.emailVerified) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), {
            platonicTermsAccepted: true,
            ageConfirmed: true,
            termsVersion: version,
            termsAcceptedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Persisted locally if profile doc isn't created yet
        }
      }
      pushToast(`Terms v${version} accepted.`, 'success');
      return nowIso;
    },
    [firebaseUser, pushToast]
  );

  // Complete any Google signInWithRedirect flow on app load
  useEffect(() => {
    let active = true;
    handleGoogleRedirectResult()
      .then(async (cred) => {
        if (!active || !cred?.user) return;
        const user = cred.user;
        if (user.emailVerified || isGoogleSignIn(user)) {
          const userRef = doc(db, 'users', user.uid);
          const existing = await getDoc(userRef);
          if (!existing.exists()) {
            await setDoc(userRef, {
              uid: user.uid,
              displayName: (user.displayName || 'VeloPal Member').slice(0, 80),
              email: user.email || '',
              phone: '',
              role: activeRole,
              city: selectedCity,
              district: getDistrictForCity(selectedCity),
              area: '',
              photoUrl: user.photoURL || '',
              idVerificationStatus: 'none',
              partnerStatus: 'not_submitted',
              platonicTermsAccepted: true,
              ageConfirmed: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
        setAuthVersion((v) => v + 1);
        pushToast(`Signed in as ${user.displayName || user.email}`, 'success');
      })
      .catch((err) => {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : null;
        if (code) setLastAuthErrorCode(code);
        if (isTooManyRequestsError(err)) {
          pushToast(
            `Too many attempts. Try again in ${formatCountdownMMSS(TOO_MANY_REQUESTS_DEFAULT_SECONDS)}.`,
            'error'
          );
        }
      });
    return () => {
      active = false;
    };
    // Run once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const signInGoogle = useCallback(
    async (role: UserRole = 'customer') => {
      setLastAuthErrorCode(null);
      try {
        const result = await signInWithGooglePopup();
        if (result.mode === 'redirect') {
          return;
        }
        const res = result.credential;
        if (res.user.emailVerified || isGoogleSignIn(res.user)) {
          const userRef = doc(db, 'users', res.user.uid);
          const existing = await getDoc(userRef);
          if (!existing.exists()) {
            await setDoc(userRef, {
              uid: res.user.uid,
              displayName: (res.user.displayName || 'VeloPal Member').slice(0, 80),
              email: res.user.email || '',
              phone: '',
              role,
              city: selectedCity,
              district: getDistrictForCity(selectedCity),
              area: '',
              photoUrl: res.user.photoURL || '',
              idVerificationStatus: 'none',
              partnerStatus: 'not_submitted',
              platonicTermsAccepted: true,
              ageConfirmed: true,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } else if (role === 'companion' && existing.data().role !== 'companion') {
            await updateDoc(userRef, { role: 'companion', updatedAt: serverTimestamp() });
          }
        }
        setAuthVersion((v) => v + 1);
        pushToast(`Signed in as ${res.user.displayName || res.user.email}`, 'success');
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : null;
        if (code) setLastAuthErrorCode(code);
        if (isTooManyRequestsError(err)) {
          pushToast(
            `Too many attempts. Try again in ${formatCountdownMMSS(TOO_MANY_REQUESTS_DEFAULT_SECONDS)}.`,
            'error'
          );
          throw err;
        }
        const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
        pushToast(msg.includes('popup-closed') ? 'Sign-in cancelled.' : msg, 'error');
      }
    },
    [selectedCity, pushToast]
  );

  const loginEmail = useCallback(
    async (email: string, password: string) => {
      setLastAuthErrorCode(null);
      try {
        await signInWithEmail(email, password);
        setAuthVersion((v) => v + 1);
        pushToast('Signed in successfully.', 'success');
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : null;
        if (code) setLastAuthErrorCode(code);
        throw err;
      }
    },
    [pushToast]
  );

  const registerEmail = useCallback(
    async (name: string, email: string, password: string, role: UserRole) => {
      setLastAuthErrorCode(null);
      try {
        const cred = await signUpWithEmail(name, email, password);
        setProfile((prev) => ({
          ...prev,
          uid: cred.user.uid,
          displayName: name.trim(),
          email: email.trim(),
          role,
        }));
        setAuthVersion((v) => v + 1);
        pushToast('Account created! Please verify your email inbox.', 'success');
      } catch (err) {
        const code =
          err && typeof err === 'object' && 'code' in err
            ? String((err as { code?: unknown }).code || '')
            : null;
        if (code) setLastAuthErrorCode(code);
        throw err;
      }
    },
    [pushToast]
  );

  const resendVerification = useCallback(async () => {
    const res = await resendVerificationEmail();
    if (res.ok) {
      pushToast('Verification email sent. Check your inbox.', 'success');
    } else if (res.error) {
      pushToast(res.error, 'error');
    }
    return res;
  }, [pushToast]);

  const refreshEmailVerification = useCallback(async (): Promise<AuthStatus> => {
    const next = await refreshAuthVerification();
    setFirebaseUser(auth.currentUser);
    setAuthVersion((v) => v + 1);
    if (next.code === 'authenticated' && next.user) {
      try {
        const userRef = doc(db, 'users', next.user.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: next.user.uid,
            displayName: (next.user.displayName || next.user.email?.split('@')[0] || 'VeloPal Member').slice(0, 80),
            email: next.user.email || '',
            phone: '',
            role: activeRole,
            city: selectedCity,
            district: getDistrictForCity(selectedCity),
            area: '',
            photoUrl: next.user.photoURL || '',
            idVerificationStatus: 'none',
            partnerStatus: 'not_submitted',
            platonicTermsAccepted: true,
            ageConfirmed: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch {
        // ignore if profile initialization already ran
      }
      pushToast('Email verified! You are ready to book.', 'success');
    }
    return next;
  }, [activeRole, selectedCity, pushToast]);

  const signOutUser = useCallback(async () => {
    await logOut();
    setLastAuthErrorCode(null);
    setBookingError(null);
    pushToast('Signed out.', 'info');
  }, [pushToast, setBookingError]);

  const switchRole = useCallback(
    async (role: UserRole) => {
      setActiveRole(role);
      setProfile((prev) => ({ ...prev, role }));
      if (firebaseUser?.emailVerified) {
        try {
          await updateDoc(doc(db, 'users', firebaseUser.uid), {
            role,
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
        }
      }
      pushToast(`Switched to ${role === 'companion' ? 'Partner' : 'Customer'} mode.`, 'info');
    },
    [firebaseUser, pushToast]
  );

  const updateProfileInfo = useCallback(
    async (patch: Partial<UserProfile>) => {
      setProfile((prev) => ({ ...prev, ...patch }));
      if (!firebaseUser?.emailVerified) {
        pushToast('Sign in with a verified email to save permanently.', 'warning');
        return;
      }
      const nextCity = patch.city ?? profile.city;
      try {
        await updateDoc(doc(db, 'users', firebaseUser.uid), {
          displayName: (patch.displayName ?? profile.displayName).slice(0, 80),
          phone: (patch.phone ?? profile.phone ?? '').slice(0, 24),
          city: nextCity,
          district: patch.district ?? getDistrictForCity(nextCity),
          area: (patch.area ?? profile.area ?? '').slice(0, 100),
          emergencyContactName: (patch.emergencyContactName ?? profile.emergencyContactName ?? '').slice(0, 80),
          emergencyContactPhone: (patch.emergencyContactPhone ?? profile.emergencyContactPhone ?? '').slice(0, 24),
          upiId: (patch.upiId ?? profile.upiId ?? '').slice(0, 100),
          updatedAt: serverTimestamp(),
        });
        pushToast('Saved successfully.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${firebaseUser.uid}`);
      }
    },
    [firebaseUser, profile, pushToast]
  );

  const saveCompanionListing = useCallback(
    async (input: SavePartnerInput): Promise<boolean> => {
      if (!firebaseUser) {
        pushToast('Please sign in first to register as a partner.', 'error');
        return false;
      }
      if (!firebaseUser.emailVerified) {
        pushToast('Please verify your email before publishing your partner profile.', 'error');
        return false;
      }
      if (effectivePartnerStatus !== 'approved') {
        pushToast('Available after admin approval', 'warning');
        return false;
      }
      const rateCheck = validateHourlyRateLimits(
        input.hourlyRate,
        platformSettings.minHourlyRate,
        platformSettings.maxHourlyRate
      );
      if (!rateCheck.valid) {
        pushToast(rateCheck.error || 'Hourly rate out of allowed range.', 'error');
        return false;
      }

      // Strictly validate Tamil Nadu district, city, area, and face photo before saving
      const cleanDistrict = input.district.trim();
      const cleanCity = input.city.trim();
      const cleanArea = input.area.trim();
      if (!cleanDistrict || !cleanCity || !cleanArea) {
        pushToast('Please select a Tamil Nadu district, city, and area before saving.', 'error');
        return false;
      }

      const nextFacePhoto = input.removeFacePhoto
        ? ''
        : typeof input.facePhoto === 'string' && input.facePhoto
          ? input.facePhoto
          : myCompanionListing?.facePhoto || '';

      if (!nextFacePhoto) {
        pushToast('Please add a clear face photo before saving your listing.', 'error');
        return false;
      }

      const nowIso = new Date().toISOString();
      const id = `comp_${firebaseUser.uid}`;
      const path = `companions/${id}`;
      const ref = doc(db, 'companions', id);
      const partnerRef = doc(db, 'partners', firebaseUser.uid);

      let docExists = Boolean(myCompanionListing);
      if (!docExists) {
        try {
          const snap = await getDoc(ref);
          docExists = snap.exists();
        } catch (err) {
          pushToast('Could not verify your listing status. Please try again.', 'error');
          console.error(err);
          return false;
        }
      }

      try {
        let slimThumb = '';
        let hasFullPhotoDoc = false;
        if (nextFacePhoto) {
          try {
            const pair = await compressCompanionPhotoPair(nextFacePhoto);
            slimThumb = pair.thumbnailDataUrl;
            await setDoc(doc(db, 'companion_photos', id), {
              ownerId: firebaseUser.uid,
              fullPhoto: pair.fullDataUrl,
              updatedAt: serverTimestamp(),
            });
            hasFullPhotoDoc = true;
            trackFirestoreOp('write', 1);
          } catch {
            recordFailedUploadToday();
          }
        }

        // Save compact portrait doc in partners/{uid} and keep companions/{id} tiny (< 8 KB thumb only)
        await setDoc(
          partnerRef,
          {
            uid: firebaseUser.uid,
            name: input.name.trim().slice(0, 80),
            district: cleanDistrict,
            city: cleanCity,
            area: cleanArea.slice(0, 100),
            facePhoto: slimThumb || nextFacePhoto.slice(0, 11000),
            facePhotoUpdatedAt: nowIso,
            approvalStatus: myCompanionListing?.approvalStatus || effectivePartnerStatus || 'approved',
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );

        const photoUrl =
          input.photoUrl && input.photoUrl.length <= 1800
            ? input.photoUrl
            : myCompanionListing?.photoUrl && myCompanionListing.photoUrl.length <= 1800
              ? myCompanionListing.photoUrl
              : '';

        if (docExists) {
          await updateDoc(ref, {
            name: input.name.trim().slice(0, 80),
            city: cleanCity,
            district: cleanDistrict,
            area: cleanArea.slice(0, 100),
            tagline: input.tagline.trim().slice(0, 140),
            bio: input.bio.trim().slice(0, 800),
            hourlyRate: Math.round(input.hourlyRate),
            languages: input.languages.slice(0, 8),
            interests: input.interests.slice(0, 10),
            activities: input.activities.slice(0, 8),
            availabilityDays: input.availabilityDays.slice(0, 7),
            isAvailable: input.isAvailable,
            photoUrl,
            thumbnailUrl: slimThumb,
            hasFullPhotoDoc,
            facePhoto: slimThumb,
            facePhotoUpdatedAt: nowIso,
            updatedAt: serverTimestamp(),
          });
          trackFirestoreOp('write', 1);
          pushToast('Partner listing updated!', 'success');
          return true;
        } else {
          await setDoc(ref, {
            ownerId: firebaseUser.uid,
            name: input.name.trim().slice(0, 80),
            city: cleanCity,
            district: cleanDistrict,
            area: cleanArea.slice(0, 100),
            tagline: input.tagline.trim().slice(0, 140),
            bio: input.bio.trim().slice(0, 800),
            hourlyRate: Math.round(input.hourlyRate),
            languages: input.languages.slice(0, 8),
            interests: input.interests.slice(0, 10),
            activities: input.activities.slice(0, 8),
            availabilityDays: input.availabilityDays.slice(0, 7),
            isAvailable: input.isAvailable,
            photoUrl,
            thumbnailUrl: slimThumb,
            hasFullPhotoDoc,
            facePhoto: slimThumb,
            facePhotoUpdatedAt: nowIso,
            rating: 0,
            reviewCount: 0,
            totalBookings: 0,
            verified: false,
            approvalStatus: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          trackFirestoreOp('write', 1);
          pushToast('Partner listing saved! Complete ID Verification to go live.', 'success');
          return true;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not save listing.';
        pushToast(`Save failed: ${msg}`, 'error');
        console.error('saveCompanionListing failed at', path, err);
        return false;
      }
    },
    [firebaseUser, myCompanionListing, effectivePartnerStatus, platformSettings, pushToast]
  );

  const togglePartnerAvailability = useCallback(
    async (isAvailable: boolean) => {
      if (!firebaseUser || !myCompanionListing) return;
      try {
        await updateDoc(doc(db, 'companions', myCompanionListing.id), {
          isAvailable,
          updatedAt: serverTimestamp(),
        });
        if (!isAvailable) {
          const affected = bookings.filter(
            (b) =>
              b.companionOwnerId === firebaseUser.uid &&
              ['pending', 'accepted', 'confirmed'].includes(b.status)
          );
          for (const bk of affected) {
            await setDoc(doc(db, 'notifications', `unavail_${bk.id}_${Date.now()}`.slice(0, 120)), {
              userId: bk.customerId,
              title: 'Partner turned unavailable',
              message: `${bk.companionName} paused availability. You can cancel booking ${bk.id} for a full refund request.`,
              type: 'partner_unavailable',
              read: false,
              createdAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
        pushToast(isAvailable ? 'You are now Available to customers.' : 'You are paused (Unavailable).', 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `companions/${myCompanionListing.id}`);
      }
    },
    [firebaseUser, myCompanionListing, bookings, pushToast]
  );

  const updatePartnerHourlyRate = useCallback(
    async (hourlyRate: number): Promise<boolean> => {
      if (!firebaseUser || !myCompanionListing) return false;
      const check = validateHourlyRateLimits(hourlyRate, platformSettings.minHourlyRate, platformSettings.maxHourlyRate);
      if (!check.valid) {
        pushToast(check.error || 'Rate outside allowed bounds.', 'error');
        return false;
      }
      try {
        await updateDoc(doc(db, 'companions', myCompanionListing.id), {
          hourlyRate: Math.round(hourlyRate),
          updatedAt: serverTimestamp(),
        });
        pushToast(`Hourly rate updated to ₹${Math.round(hourlyRate)}/hr.`, 'success');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `companions/${myCompanionListing.id}`);
      }
    },
    [firebaseUser, myCompanionListing, platformSettings, pushToast]
  );

  const submitPartnerKyc = useCallback(
    async (input: SubmitPartnerKycInput): Promise<boolean> => {
      if (!firebaseUser?.emailVerified) {
        pushToast('Please sign in with a verified Google or email account first.', 'error');
        return false;
      }
      const pinCheck = validatePincode(input.pincode);
      if (!pinCheck.valid) {
        pushToast(pinCheck.error || 'Invalid pincode.', 'error');
        return false;
      }

      let idProofUrl = '';
      let addressProofUrl = '';
      let selfieVideoUrl = input.selfieVideoUrl || '';
      const uploadedAtIso = input.selfieVideoUploadedAt || new Date().toISOString();

      try {
        input.onProgress?.(5);
        const idRes = await uploadVerificationImageWithFallback({
          uid: firebaseUser.uid,
          fileType: 'idProof',
          file: input.idProofFile,
          onProgress: (pct) => input.onProgress?.(5 + Math.round(pct * 0.4)),
        });
        idProofUrl = idRes.url;

        const addrRes = await uploadVerificationImageWithFallback({
          uid: firebaseUser.uid,
          fileType: 'addressProof',
          file: input.addressProofFile,
          onProgress: (pct) => input.onProgress?.(45 + Math.round(pct * 0.4)),
        });
        addressProofUrl = addrRes.url;

        if (!selfieVideoUrl) {
          if (!input.selfieVideoBlob) {
            pushToast('Please record and upload your live selfie video first.', 'error');
            return false;
          }
          const uploadRes = await uploadSelfieVideoWithFallback({
            uid: firebaseUser.uid,
            blob: input.selfieVideoBlob,
            durationSec: input.selfieVideoDurationSec || 8,
            codeId: input.livenessCodeId || myLivenessCode?.id,
            onProgress: (pct) => input.onProgress?.(85 + Math.round(pct * 0.1)),
          });
          selfieVideoUrl = uploadRes.url;
        }
        input.onProgress?.(96);
      } catch {
        pushToast(SELFIE_VIDEO_UPLOAD_ERROR_MSG, 'error');
        return false;
      }

      // Mark the liveness code used once (if not already marked during Step 2 upload)
      const codeIdToMark = input.livenessCodeId || myLivenessCode?.id;
      if (codeIdToMark && !myLivenessCode?.used) {
        try {
          await updateDoc(doc(db, 'verifications', firebaseUser.uid, 'codes', codeIdToMark), {
            used: true,
            usedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal if already marked used on video submit
        }
      }

      const kycId = `kyc_${firebaseUser.uid}`;
      const path = `partnerKyc/${kycId}`;
      const payload: Record<string, unknown> = {
        userId: firebaseUser.uid,
        userName: profile.displayName.slice(0, 80),
        userEmail: (firebaseUser.email || '').slice(0, 160),
        docType: input.docType,
        idProofUrl,
        idProofName: input.idProofFile.name.slice(0, 160),
        addressProofUrl,
        addressProofName: input.addressProofFile.name.slice(0, 160),
        selfieVideoUrl,
        selfieVideoDurationSec: Math.min(15, Math.max(0, Math.round(input.selfieVideoDurationSec))),
        selfieVideoUploadedAt: uploadedAtIso,
        fullAddress: input.fullAddress.trim().slice(0, 400),
        district: input.district.slice(0, 60),
        city: input.city.slice(0, 60),
        pincode: pinCheck.normalized,
        termsVersion: input.termsVersion.slice(0, 40),
        termsAcceptedAt: input.termsAcceptedAt.slice(0, 40),
        status: 'pending' as const,
        rejectionReason: '',
      };
      if (input.livenessCode && /^\d{6}$/.test(input.livenessCode)) {
        payload.livenessCode = input.livenessCode;
      }
      if (codeIdToMark) {
        payload.livenessCodeId = codeIdToMark.slice(0, 128);
      }
      if (input.livenessCodeCreatedAt) {
        payload.livenessCodeCreatedAt = input.livenessCodeCreatedAt.slice(0, 40);
      }
      if (input.livenessCodeExpiresAt) {
        payload.livenessCodeExpiresAt = input.livenessCodeExpiresAt.slice(0, 40);
      }

      try {
        const existingSnap = await getDoc(doc(db, 'partnerKyc', kycId));
        if (existingSnap.exists()) {
          await updateDoc(doc(db, 'partnerKyc', kycId), {
            ...payload,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(doc(db, 'partnerKyc', kycId), {
            ...payload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        input.onProgress?.(100);
        setProfile((prev) => ({ ...prev, idVerificationStatus: 'pending' }));
        pushToast('Partner verification submitted! Admin will review your video & documents.', 'success');
        return true;
      } catch (err) {
        console.error('partnerKyc write failed:', path, err);
        pushToast(SELFIE_VIDEO_UPLOAD_ERROR_MSG, 'error');
        return false;
      }
    },
    [firebaseUser, profile.displayName, myLivenessCode, pushToast]
  );

  // Spark-plan friendly: generate a random 6-digit code with crypto.getRandomValues (never Math.random)
  // Show it instantly on screen and persist at verifications/{uid}/codes/{codeId}
  const requestLivenessCode = useCallback(async (): Promise<{ ok: boolean; error?: string }> => {
    if (!firebaseUser) {
      return { ok: false, error: 'Please sign in first to save your 6-digit liveness code.' };
    }
    const code = generateCryptoLivenessCode();
    const nowMs = Date.now();
    const expiresMs = nowMs + APP_CONFIG.fileLimits.livenessCodeExpiryMinutes * 60 * 1000;
    const codeId = `code_${nowMs}_${generateCryptoLivenessCode()}`;
    const createdAtIso = new Date(nowMs).toISOString();
    const expiresAtIso = new Date(expiresMs).toISOString();

    // Show code instantly on screen
    setMyLivenessCode({
      id: codeId,
      userId: firebaseUser.uid,
      code,
      createdAt: createdAtIso,
      expiresAt: expiresAtIso,
      used: false,
    });

    try {
      await setDoc(doc(db, 'verifications', firebaseUser.uid, 'codes', codeId), {
        code,
        createdAt: serverTimestamp(),
        expiresAt: Timestamp.fromMillis(expiresMs),
        used: false,
      });
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not save liveness code.';
      return { ok: false, error: `Could not save verification code: ${msg}` };
    }
  }, [firebaseUser]);

  // Upload recorded selfie video: Firebase Storage first, automatic Firestore base64/chunked fallback
  const uploadSelfieVideo = useCallback(
    async (
      blob: Blob,
      durationSec: number,
      onProgress: (percent: number) => void
    ): Promise<{ ok: boolean; url?: string; uploadedAt?: string; error?: string }> => {
      if (!firebaseUser) {
        return { ok: false, error: 'Please sign in first before uploading your selfie video.' };
      }
      if (!firebaseUser.emailVerified) {
        return { ok: false, error: 'Please verify your email address before uploading your selfie video.' };
      }
      try {
        const result = await uploadSelfieVideoWithFallback({
          uid: firebaseUser.uid,
          blob,
          durationSec,
          codeId: myLivenessCode?.id,
          onProgress,
        });
        const uploadedAt = new Date().toISOString();

        if (myLivenessCode?.id && !myLivenessCode.used) {
          try {
            await updateDoc(doc(db, 'verifications', firebaseUser.uid, 'codes', myLivenessCode.id), {
              used: true,
              usedAt: serverTimestamp(),
            });
            setMyLivenessCode((prev) =>
              prev && prev.id === myLivenessCode.id ? { ...prev, used: true, usedAt: uploadedAt } : prev
            );
          } catch (markErr) {
            console.warn('Could not mark liveness code used:', markErr);
          }
        }
        pushToast('Selfie video uploaded securely!', 'success');
        return { ok: true, url: result.url, uploadedAt };
      } catch {
        return { ok: false, error: SELFIE_VIDEO_UPLOAD_ERROR_MSG };
      }
    },
    [firebaseUser, myLivenessCode, pushToast]
  );

  const subscribeCityAlert = useCallback(
    async (city: string, email?: string) => {
      setNotifiedCities((prev) => Array.from(new Set([...prev, city])));
      if (firebaseUser?.emailVerified) {
        const id = `alert_${firebaseUser.uid}_${city.replace(/[^a-zA-Z0-9]/g, '_')}`;
        try {
          await setDoc(doc(db, 'cityAlerts', id), {
            userId: firebaseUser.uid,
            email: (email || firebaseUser.email || '').slice(0, 160),
            city,
            district: getDistrictForCity(city),
            createdAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal
        }
      }
      pushToast(`We will notify you when verified partners join ${city}!`, 'success');
    },
    [firebaseUser, pushToast]
  );

  const loadCompanionFullPhoto = useCallback(async (companionId: string): Promise<string | null> => {
    try {
      const snap = await retryReadWithBackoff(() => getDoc(doc(db, 'companion_photos', companionId)));
      trackFirestoreOp('read', 1);
      if (!snap.exists()) return null;
      const data = snap.data() as { fullPhoto?: unknown };
      return typeof data.fullPhoto === 'string' && data.fullPhoto ? data.fullPhoto : null;
    } catch {
      return null;
    }
  }, []);

  const createBooking = useCallback(
    async (input: CreateBookingInput): Promise<Booking | null> => {
      setBookingError(null);
      const liveAuth = await getAuthStatus({ waitForReady: true, verifyToken: true });
      if (!liveAuth.isSignedIn || !liveAuth.isVerified || !liveAuth.user) {
        const reason = liveAuth.reason || AUTH_ERROR_MESSAGES.NOT_SIGNED_IN;
        setBookingError(reason);
        pushToast(reason, 'error');
        return null;
      }
      const activeUser = liveAuth.user;

      // New-account 10-minute throttle & complete profile gate
      const eligibility = checkBookingEligibility({
        accountCreatedAtIso: activeUser.metadata?.creationTime || profile.createdAt || null,
        profile,
      });
      if (!eligibility.allowed) {
        setBookingError(eligibility.reason);
        pushToast(eligibility.reason, 'warning');
        return null;
      }

      // Rate limit: max 10 bookings per hour per user (never counts failed network requests)
      const rl = checkRateLimit('booking', activeUser.uid, APP_CONFIG.rateLimits.maxBookingsPerHour);
      if (!rl.allowed) {
        const waitText = formatWaitDuration(rl.waitSeconds || 30);
        const reason =
          rl.cooldownSeconds > 0
            ? `Cooldown limit reached after repeated failed attempts. Wait ${waitText} and try again.`
            : `Hourly booking limit reached (max ${APP_CONFIG.rateLimits.maxBookingsPerHour} bookings/hour). Wait ${waitText} and try again.`;
        setBookingError(reason);
        pushToast(reason, 'warning');
        return null;
      }

      // reCAPTCHA v3 bot check (placeholder passes gracefully in dev/preview)
      const captcha = await executeRecaptchaToken('booking_create');
      if (!captcha.ok) {
        recordFailureCooldown('booking', activeUser.uid);
        const reason = 'Verification check failed. Please try again.';
        setBookingError(reason);
        pushToast(reason, 'error');
        return null;
      }

      // Slot conflict check for both partner & customer
      const conflict = findConflictingBooking(bookings, {
        companionId: input.companion.id,
        customerId: activeUser.uid,
        date: input.date,
        timeSlot: input.timeSlot,
        durationHours: input.durationHours,
      });
      if (conflict.conflict) {
        setBookingError(conflict.reason);
        pushToast(conflict.reason, 'warning');
        return null;
      }

      const pricing = calculateBookingPricing(
        input.companion.hourlyRate,
        input.durationHours,
        APP_CONFIG.platformCommissionRate
      );
      // Deterministic ID prevents duplicate bookings on double-tap
      const id = createDeterministicBookingId(
        activeUser.uid,
        input.companion.id,
        input.date,
        input.timeSlot
      );
      let targetId = id;
      let currentOp: OperationType = OperationType.GET;
      try {
        const bookingRef = doc(db, 'bookings', id);
        await runTransaction(db, async (tx) => {
          currentOp = OperationType.GET;
          const existingSnap = await tx.get(bookingRef);
          let writeRef = bookingRef;
          if (existingSnap.exists()) {
            const st = String(existingSnap.data()?.status || '');
            if (!['declined', 'cancelled'].includes(st)) {
              throw new Error('DUPLICATE_BOOKING_SLOT');
            }
            // Rebooking a previously declined/cancelled slot creates a fresh doc so history and createdAt remain immutable.
            targetId = `${id}_${Date.now().toString(36).slice(-5)}`.slice(0, 120);
            writeRef = doc(db, 'bookings', targetId);
          }
          currentOp = OperationType.CREATE;
          tx.set(writeRef, {
            customerId: activeUser.uid,
            customerName: profile.displayName.slice(0, 80),
            companionId: input.companion.id,
            companionOwnerId: input.companion.ownerId,
            companionName: input.companion.name.slice(0, 80),
            companionCity: input.companion.city,
            companionDistrict: input.companion.district,
            activity: input.activity.slice(0, 60),
            date: input.date,
            timeSlot: input.timeSlot,
            durationHours: pricing.durationHours,
            meetingPlace: input.meetingPlace.trim().slice(0, 180),
            hourlyRate: pricing.hourlyRate,
            totalAmount: pricing.totalAmount,
            commissionAmount: pricing.commissionAmount,
            companionPayout: pricing.companionPayout,
            status: 'pending',
            paymentProvider: APP_CONFIG.activePaymentProvider,
            paymentStatus: 'unpaid',
            paymentAttempts: 0,
            refundRequested: false,
            payoutFrozen: false,
            platonicConfirmed: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });

        recordRateAction('booking', activeUser.uid);
        trackFirestoreOp('write', 1);
        const nowIso = new Date().toISOString();
        const created: Booking = {
          id: targetId,
          customerId: activeUser.uid,
          customerName: profile.displayName,
          companionId: input.companion.id,
          companionOwnerId: input.companion.ownerId,
          companionName: input.companion.name,
          companionCity: input.companion.city,
          companionDistrict: input.companion.district,
          companionPhotoUrl: input.companion.thumbnailUrl || input.companion.photoUrl,
          activity: input.activity,
          date: input.date,
          timeSlot: input.timeSlot,
          durationHours: pricing.durationHours,
          meetingPlace: input.meetingPlace.trim(),
          hourlyRate: pricing.hourlyRate,
          totalAmount: pricing.totalAmount,
          commissionAmount: pricing.commissionAmount,
          companionPayout: pricing.companionPayout,
          status: 'pending',
          paymentProvider: APP_CONFIG.activePaymentProvider,
          paymentStatus: 'unpaid',
          paymentAttempts: 0,
          refundRequested: false,
          payoutFrozen: false,
          platonicConfirmed: true,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        pushToast(`Booking request sent to ${input.companion.name}!`, 'success');
        return created;
      } catch (err) {
        if (err instanceof Error && err.message === 'DUPLICATE_BOOKING_SLOT') {
          const reason = 'You already have a booking for this exact time slot.';
          setBookingError(reason);
          pushToast(reason, 'warning');
          return null;
        }
        if (isSessionExpiredError(err)) {
          setBookingError(AUTH_ERROR_MESSAGES.SESSION_EXPIRED);
          pushToast(AUTH_ERROR_MESSAGES.SESSION_EXPIRED, 'error');
          return null;
        }
        if (isTooManyRequestsError(err)) {
          const reason = `Too many attempts. Try again in ${formatCountdownMMSS(TOO_MANY_REQUESTS_DEFAULT_SECONDS)}. Use Google sign-in instead.`;
          setBookingError(reason);
          pushToast(reason, 'error');
          return null;
        }
        if (isNetworkError(err)) {
          const reason = 'Network error. Your booking limit was not affected — check your connection and try again.';
          setBookingError(reason);
          pushToast(reason, 'warning');
          return null;
        }
        recordFailureCooldown('booking', activeUser.uid);
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Could not create booking. Please try again.';
        setBookingError(message);
        pushToast(message, 'error');
        handleFirestoreError(err, currentOp, `bookings/${targetId}`);
      }
    },
    [profile, bookings, pushToast, setBookingError]
  );

  const updateBookingStatus = useCallback(
    async (bookingId: string, status: BookingStatus) => {
      if (!firebaseUser?.emailVerified) return;
      try {
        await updateDoc(doc(db, 'bookings', bookingId), {
          status,
          updatedAt: serverTimestamp(),
        });
        trackFirestoreOp('write', 1);
        pushToast(`Booking marked as ${status}.`, 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bookings/${bookingId}`);
      }
    },
    [firebaseUser, pushToast]
  );

  const cancelBookingWithRefund = useCallback(
    async (
      bookingId: string,
      reason: string,
      cancelledBy: 'customer' | 'partner'
    ): Promise<{ ok: boolean; error?: string; refundAmount?: number }> => {
      if (!firebaseUser?.emailVerified) {
        return { ok: false, error: 'Please sign in with a verified account.' };
      }
      const booking = bookings.find((b) => b.id === bookingId);
      if (!booking) return { ok: false, error: 'Booking not found.' };
      const calc = calculateCancellationRefund({ booking, cancelledBy });
      const cleanReason = reason.trim().slice(0, 300) || `Cancelled by ${cancelledBy}`;
      const shouldRequestRefund = calc.refundAmount > 0;

      try {
        await updateDoc(doc(db, 'bookings', bookingId), {
          status: 'cancelled',
          cancelledBy,
          cancellationReason: cleanReason,
          refundRequested: shouldRequestRefund,
          updatedAt: serverTimestamp(),
        });
        if (shouldRequestRefund) {
          const refundId = `ref_${bookingId}`.slice(0, 120);
          await setDoc(doc(db, 'refunds', refundId), {
            bookingId,
            customerId: booking.customerId,
            customerName: booking.customerName.slice(0, 80),
            partnerOwnerId: booking.companionOwnerId,
            partnerName: booking.companionName.slice(0, 80),
            requestedBy: cancelledBy,
            amount: calc.refundAmount,
            refundPercent: calc.refundPercent,
            reason: cleanReason,
            status: 'requested',
            walletReversed: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const otherUid = cancelledBy === 'customer' ? booking.companionOwnerId : booking.customerId;
        await setDoc(doc(db, 'notifications', `cn_${bookingId}_${Date.now()}`.slice(0, 120)), {
          userId: otherUid,
          title: 'Booking cancelled',
          message: `Booking on ${booking.date} (${booking.timeSlot}) was cancelled by ${cancelledBy}. ${calc.policyLabel}`.slice(0, 400),
          type: 'booking_cancelled',
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        await setDoc(doc(db, 'notifications', `cna_${bookingId}_${Date.now()}`.slice(0, 120)), {
          userId: 'admin',
          title: shouldRequestRefund ? 'Refund requested' : 'Booking cancelled',
          message: `${cancelledBy} cancelled ${booking.id}. ${shouldRequestRefund ? `Refund ₹${calc.refundAmount} (${calc.refundPercent}%) requested.` : 'No payment to refund.'}`.slice(0, 400),
          type: 'booking_cancelled',
          read: false,
          createdAt: serverTimestamp(),
        }).catch(() => {});
        pushToast(
          shouldRequestRefund
            ? `Cancelled. Refund request for ₹${calc.refundAmount} (${calc.refundPercent}%) sent to admin.`
            : 'Booking cancelled.',
          'info'
        );
        return { ok: true, refundAmount: calc.refundAmount };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not cancel booking.';
        pushToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [firebaseUser, bookings, pushToast]
  );

  const submitBookingPayment = useCallback(
    async (
      bookingId: string,
      utrNumber: string,
      screenshotFile: File | null
    ): Promise<{ ok: boolean; error?: string; screenshotFailed?: boolean }> => {
      if (!firebaseUser?.emailVerified) {
        return { ok: false, error: 'Please sign in with a verified account first.' };
      }
      const existingUtrs = bookings
        .filter((b) => b.id !== bookingId && b.utrNumber)
        .map((b) => b.utrNumber as string);

      const check = validatePaymentSubmission(utrNumber, Boolean(screenshotFile), existingUtrs);
      if (!check.valid) {
        return { ok: false, error: check.error };
      }

      // Look up booking details for payments/{bookingId}
      let targetBooking = bookings.find((b) => b.id === bookingId) || null;
      if (!targetBooking) {
        try {
          const bSnap = await getDoc(doc(db, 'bookings', bookingId));
          if (bSnap.exists()) {
            targetBooking = mapBookingDoc(bSnap.id, bSnap.data() as Record<string, unknown>);
          }
        } catch {
          // Proceed with fallback metadata below
        }
      }

      // Enforce max 5 payment submissions per booking
      const currentAttempts = Number(targetBooking?.paymentAttempts || 0);
      if (currentAttempts >= APP_CONFIG.rateLimits.maxPaymentAttemptsPerBooking) {
        return {
          ok: false,
          error: `Payment submission limit reached (${APP_CONFIG.rateLimits.maxPaymentAttemptsPerBooking} per booking). Please contact support.`,
        };
      }

      // Server-side duplicate UTR lock check
      if (check.normalizedUtr) {
        try {
          const utrSnap = await getDoc(doc(db, 'usedUtrs', check.normalizedUtr));
          if (utrSnap.exists() && utrSnap.data()?.bookingId !== bookingId) {
            return { ok: false, error: 'Duplicate UTR: this transaction ID was already submitted.' };
          }
        } catch {
          // Proceed to create lock below which also enforces !exists in rules
        }
      }

      // Try Storage first, then compressed base64 Firestore fallback.
      // Never block submission if screenshot fails — UTR and payment details must always reach admin.
      let screenshotRef = '';
      let screenshotMimeType = '';
      let screenshotFailed = false;
      if (screenshotFile) {
        const uploadRes = await uploadPaymentScreenshotWithFallback({
          bookingId,
          uid: firebaseUser.uid,
          file: screenshotFile,
        });
        screenshotRef = uploadRes.ref;
        screenshotMimeType = uploadRes.mimeType;
        screenshotFailed = uploadRes.failed;
        if (screenshotFailed) recordFailedUploadToday();
      }

      try {
        if (check.normalizedUtr) {
          try {
            await setDoc(doc(db, 'usedUtrs', check.normalizedUtr), {
              utr: check.normalizedUtr,
              bookingId,
              userId: firebaseUser.uid,
              createdAt: serverTimestamp(),
            });
          } catch {
            // If lock already exists for this same bookingId, continue updating payment record
          }
        }

        const amount = Number(targetBooking?.totalAmount || 0);
        const platformFee =
          targetBooking?.commissionAmount !== undefined
            ? Number(targetBooking.commissionAmount)
            : Math.round(amount * APP_CONFIG.platformCommissionRate);
        const partnerEarning =
          targetBooking?.companionPayout !== undefined
            ? Number(targetBooking.companionPayout)
            : Math.max(0, amount - platformFee);
        const customerName = (targetBooking?.customerName || profile.displayName || 'Customer')
          .trim()
          .slice(0, 80);
        const customerPhone = (profile.phone || '').trim().slice(0, 24);
        const partnerId = (targetBooking?.companionId || 'unknown').slice(0, 128);
        const partnerOwnerId = (targetBooking?.companionOwnerId || '').slice(0, 128);
        const partnerName = (targetBooking?.companionName || 'Partner').trim().slice(0, 80);

        const paymentPayload: Record<string, unknown> = {
          bookingId,
          customerId: firebaseUser.uid,
          customerName,
          customerPhone,
          partnerId,
          partnerName,
          bookingDate: (targetBooking?.date || '').slice(0, 20),
          bookingTimeSlot: (targetBooking?.timeSlot || '').slice(0, 20),
          amount: Math.max(100, amount),
          platformFee: Math.max(0, platformFee),
          partnerEarning: Math.max(0, partnerEarning),
          utr: check.normalizedUtr || '',
          screenshotRef: screenshotRef.slice(0, 2000),
          screenshotMimeType: screenshotMimeType.slice(0, 80),
          status: 'pending_verification',
          rejectionReason: '',
          submittedAt: serverTimestamp(),
        };
        if (partnerOwnerId) {
          paymentPayload.partnerOwnerId = partnerOwnerId;
        }

        // Write authoritative payment verification doc at payments/{bookingId}
        await setDoc(doc(db, 'payments', bookingId), paymentPayload);

        // Keep booking unconfirmed ("Payment pending verification") until admin explicitly approves
        const nextAttempts = Math.min(APP_CONFIG.rateLimits.maxPaymentAttemptsPerBooking, currentAttempts + 1);
        const updatePayload: Record<string, unknown> = {
          paymentStatus: 'submitted',
          paymentAttempts: nextAttempts,
          updatedAt: serverTimestamp(),
        };
        if (check.normalizedUtr) updatePayload.utrNumber = check.normalizedUtr;
        if (screenshotRef) updatePayload.paymentScreenshotUrl = screenshotRef.slice(0, 2000);
        await updateDoc(doc(db, 'bookings', bookingId), updatePayload);
        trackFirestoreOp('write', 2);

        // Create real-time admin notification
        try {
          const notifId = `pay_${bookingId}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
          await setDoc(doc(db, 'notifications', notifId), {
            userId: 'admin',
            title: 'New payment to verify',
            message: `New payment to verify: ₹${amount || Math.max(100, amount)} from ${customerName}`.slice(0, 400),
            type: 'payment_submitted',
            read: false,
            createdAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal: payment doc & booking status are already saved for admin
        }

        pushToast(
          screenshotFailed
            ? 'Payment submitted with UTR! Screenshot could not upload, admin will verify your UTR.'
            : 'Payment submitted. Waiting for admin approval.',
          screenshotFailed ? 'warning' : 'success'
        );
        return { ok: true, screenshotFailed };
      } catch (err) {
        if (isTooManyRequestsError(err)) {
          return {
            ok: false,
            error: `Too many attempts. Try again in ${formatCountdownMMSS(TOO_MANY_REQUESTS_DEFAULT_SECONDS)}. Use Google sign-in instead.`,
          };
        }
        if (isNetworkError(err)) {
          return {
            ok: false,
            error: 'Network error. Your payment attempt limit was not affected — check your connection and try again.',
          };
        }
        const msg = err instanceof Error ? err.message : 'Submission failed.';
        return { ok: false, error: msg };
      }
    },
    [firebaseUser, bookings, profile.displayName, profile.phone, pushToast]
  );

  const recordVerifiedRazorpayPayment = useCallback(
    async (
      bookingId: string,
      orderId: string,
      paymentId: string
    ): Promise<{ ok: boolean; error?: string }> => {
      const liveAuth = await getAuthStatus({ waitForReady: true, verifyToken: true });
      if (!liveAuth.isSignedIn || !liveAuth.isVerified || !liveAuth.user) {
        return { ok: false, error: liveAuth.reason || AUTH_ERROR_MESSAGES.NOT_SIGNED_IN };
      }
      const user = liveAuth.user;
      let targetBooking = bookings.find((b) => b.id === bookingId) || null;
      if (!targetBooking) {
        try {
          const bSnap = await getDoc(doc(db, 'bookings', bookingId));
          if (bSnap.exists()) {
            targetBooking = mapBookingDoc(bSnap.id, bSnap.data() as Record<string, unknown>);
          }
        } catch {
          // continue with minimal metadata
        }
      }
      try {
        const amount = Number(targetBooking?.totalAmount || 0);
        const platformFee =
          targetBooking?.commissionAmount !== undefined
            ? Number(targetBooking.commissionAmount)
            : Math.round(amount * APP_CONFIG.platformCommissionRate);
        const partnerEarning =
          targetBooking?.companionPayout !== undefined
            ? Number(targetBooking.companionPayout)
            : Math.max(0, amount - platformFee);
        const customerName = (targetBooking?.customerName || profile.displayName || 'Customer')
          .trim()
          .slice(0, 80);
        const customerPhone = (profile.phone || '').trim().slice(0, 24);
        const partnerId = (targetBooking?.companionId || 'unknown').slice(0, 128);
        const partnerOwnerId = (targetBooking?.companionOwnerId || '').slice(0, 128);
        const partnerName = (targetBooking?.companionName || 'Partner').trim().slice(0, 80);
        const safePaymentId = paymentId.trim().slice(0, 32);
        const safeOrderRef = `razorpay_verified:${orderId.trim()}`.slice(0, 2000);

        const paymentPayload: Record<string, unknown> = {
          bookingId,
          customerId: user.uid,
          customerName,
          customerPhone,
          partnerId,
          partnerName,
          bookingDate: (targetBooking?.date || '').slice(0, 20),
          bookingTimeSlot: (targetBooking?.timeSlot || '').slice(0, 20),
          amount: Math.max(100, amount),
          platformFee: Math.max(0, platformFee),
          partnerEarning: Math.max(0, partnerEarning),
          utr: safePaymentId,
          screenshotRef: safeOrderRef,
          screenshotMimeType: 'razorpay/verified',
          status: 'pending_verification',
          rejectionReason: '',
          submittedAt: serverTimestamp(),
        };
        if (partnerOwnerId) paymentPayload.partnerOwnerId = partnerOwnerId;

        await setDoc(doc(db, 'payments', bookingId), paymentPayload);

        const currentAttempts = Number(targetBooking?.paymentAttempts || 0);
        const nextAttempts = Math.min(3, currentAttempts + 1);
        await updateDoc(doc(db, 'bookings', bookingId), {
          paymentStatus: 'submitted',
          utrNumber: safePaymentId,
          paymentScreenshotUrl: safeOrderRef,
          paymentAttempts: nextAttempts,
          updatedAt: serverTimestamp(),
        });
        trackFirestoreOp('write', 2);

        try {
          const notifId = `rzp_${bookingId}_${Date.now()}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120);
          await setDoc(doc(db, 'notifications', notifId), {
            userId: 'admin',
            title: 'Razorpay payment verified',
            message: `Razorpay payment verified (${safePaymentId}): ₹${amount} from ${customerName}`.slice(0, 400),
            type: 'payment_submitted',
            read: false,
            createdAt: serverTimestamp(),
          });
        } catch {
          // non-fatal
        }

        pushToast('Payment verified via Razorpay!', 'success');
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Could not save verified payment.';
        return { ok: false, error: msg };
      }
    },
    [bookings, profile.displayName, profile.phone, pushToast]
  );

  const sendChatMessage = useCallback(
    async (bookingId: string, rawText: string) => {
      const result = sanitizeChatMessage(rawText);
      if (!result.text || !firebaseUser?.emailVerified) return { wasFiltered: false, reasons: [] };
      const msgId = `msg_${Date.now()}`;
      try {
        await setDoc(doc(db, 'bookings', bookingId, 'messages', msgId), {
          senderId: firebaseUser.uid,
          senderName: profile.displayName.slice(0, 80),
          text: result.text,
          wasFiltered: result.wasFiltered,
          createdAt: serverTimestamp(),
        });
        if (result.wasFiltered) pushToast(result.reasons.join(' · '), 'warning');
        return { wasFiltered: result.wasFiltered, reasons: result.reasons };
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `bookings/${bookingId}/messages/${msgId}`);
      }
    },
    [firebaseUser, profile.displayName, pushToast]
  );

  const submitReview = useCallback(
    async (booking: Booking, rating: number, comment: string) => {
      if (!firebaseUser?.emailVerified) return;
      const isCustomer = booking.customerId === firebaseUser.uid;
      const revId = `rev_${Date.now()}`;
      try {
        await setDoc(doc(db, 'reviews', revId), {
          bookingId: booking.id,
          authorId: firebaseUser.uid,
          authorName: profile.displayName.slice(0, 80),
          targetUserId: isCustomer ? booking.companionOwnerId : booking.customerId,
          companionId: booking.companionId,
          rating,
          comment: comment.trim().slice(0, 400),
          direction: isCustomer ? 'customer_to_companion' : 'companion_to_customer',
          createdAt: serverTimestamp(),
        });
        pushToast('Review submitted. Thank you!', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reviews/${revId}`);
      }
    },
    [firebaseUser, profile.displayName, pushToast]
  );

  const savePartnerPayoutUpi = useCallback(
    async (upiId: string, holderName: string): Promise<{ ok: boolean; error?: string }> => {
      if (!firebaseUser?.emailVerified) {
        return { ok: false, error: 'Please sign in with a verified account.' };
      }
      if (!payoutUpiLock.allowed) {
        return { ok: false, error: payoutUpiLock.reason || 'UPI ID changes are temporarily locked.' };
      }
      const check = validatePayoutUpiId(upiId);
      if (!check.valid) {
        return { ok: false, error: check.error || 'Enter a valid UPI ID.' };
      }
      const cleanHolder = holderName.trim().slice(0, 80);
      if (cleanHolder.length < 2) {
        return { ok: false, error: 'Enter the account holder name.' };
      }
      const oldValue = myPayoutUpi?.upiId || '';
      const nextHistory = appendUpiHistory(
        myPayoutUpi?.history || [],
        oldValue,
        check.normalized,
        new Date().toISOString()
      );
      const match = evaluateUpiNameMatch(resolvedVerifiedName, cleanHolder);
      try {
        // Partner writes ONLY upiId, holderName, history, updatedAt per security rules (merge preserves admin fields so staleness check detects edits cleanly)
        await setDoc(
          doc(db, 'partners', firebaseUser.uid, 'payout', 'default'),
          {
            upiId: check.normalized,
            holderName: cleanHolder,
            updatedAt: serverTimestamp(),
            history: nextHistory,
          },
          { merge: true }
        );
        if (match.status === 'match') {
          pushToast('Payout UPI saved — name matches your ID.', 'success');
        } else if (match.status === 'partial') {
          pushToast('Payout UPI saved — name partly matches. Admin will review.', 'warning');
        } else {
          pushToast("Payout UPI saved, but name doesn't match your ID.", 'warning');
        }
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to save payout UPI.';
        pushToast(msg, 'error');
        return { ok: false, error: msg };
      }
    },
    [firebaseUser, myPayoutUpi, payoutUpiLock, resolvedVerifiedName, pushToast]
  );

  const requestPayout = useCallback(
    async (amount: number, overrideUpiId?: string) => {
      if (!firebaseUser?.emailVerified) {
        pushToast('Sign in to request a withdrawal.', 'error');
        return;
      }
      const targetUpi = (myPayoutUpi?.upiId || overrideUpiId || '').trim();
      if (!targetUpi) {
        pushToast('Add your payout UPI first', 'warning');
        return;
      }
      const approvalState = resolveUpiApprovalState(myPayoutUpi, resolvedVerifiedName);
      if (!approvalState.canWithdraw) {
        pushToast(
          approvalState.withdrawBlockReason ||
            'Payout UPI requires admin approval before withdrawal.',
          'error'
        );
        return;
      }
      const upiCheck = validatePayoutUpiId(targetUpi);
      if (!upiCheck.valid) {
        pushToast(upiCheck.error || 'Enter a valid UPI ID.', 'error');
        return;
      }
      if (amount < APP_CONFIG.minWithdrawalAmount || amount > partnerStats.availableBalance) {
        pushToast(`Enter an amount between ₹${APP_CONFIG.minWithdrawalAmount} and ₹${partnerStats.availableBalance}.`, 'error');
        return;
      }
      const id = `pay_${Date.now()}`;
      try {
        await setDoc(doc(db, 'payouts', id), {
          companionOwnerId: firebaseUser.uid,
          companionName: (resolvedVerifiedName || profile.displayName).slice(0, 80),
          upiId: upiCheck.normalized,
          amount,
          status: 'requested',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        pushToast(`Withdrawal request of ₹${amount} sent to admin.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `payouts/${id}`);
      }
    },
    [firebaseUser, myPayoutUpi, resolvedVerifiedName, profile.displayName, partnerStats.availableBalance, pushToast]
  );

  const updateBookingTrackingStatus = useCallback(
    async (bookingId: string, status: TrackingMeetStatus) => {
      if (!firebaseUser) return;
      const nowIso = new Date().toISOString();
      const target = bookings.find((b) => b.id === bookingId);
      try {
        const patch: Record<string, unknown> = {
          trackingStatus: status,
          updatedAt: serverTimestamp(),
        };
        if (status === 'arrived' || status === 'in_meet') patch.meetStartedAt = nowIso;
        if (status === 'finished') patch.meetEndedAt = nowIso;
        await updateDoc(doc(db, 'bookings', bookingId), patch);

        if (status === 'finished' && target?.tripShareToken) {
          await setDoc(
            doc(db, 'trip_shares', target.tripShareToken),
            { active: false, updatedAt: serverTimestamp() },
            { merge: true }
          ).catch(() => {});
        }
        pushToast(
          status === 'arrived'
            ? 'Marked as arrived! Stay safe.'
            : status === 'finished'
              ? 'Meet finished — live tracking stopped.'
              : 'Tracking status updated.',
          'success'
        );
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not update tracking status.', 'error');
      }
    },
    [firebaseUser, bookings, pushToast]
  );

  const createTripShareLink = useCallback(
    async (
      booking: Booking,
      myLive?: LiveLocationDoc,
      venue?: { name: string; lat: number; lng: number }
    ): Promise<string | null> => {
      if (!firebaseUser) {
        pushToast('Sign in to share your live trip.', 'error');
        return null;
      }
      const token = booking.tripShareToken || generateTripShareToken();
      const expiresAt = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString();
      const isCompanion = booking.companionOwnerId === firebaseUser.uid;
      try {
        await setDoc(
          doc(db, 'trip_shares', token),
          {
            token,
            bookingId: booking.id,
            ownerUid: firebaseUser.uid,
            ownerName: profile.displayName.slice(0, 80),
            partnerName: (isCompanion ? booking.customerName : booking.companionName).slice(0, 80),
            venueName: (venue?.name || booking.meetingPlace).slice(0, 140),
            ...(venue ? { venueLat: venue.lat, venueLng: venue.lng } : {}),
            ...(myLive ? { lat: myLive.lat, lng: myLive.lng, accuracy: myLive.accuracy } : {}),
            active: true,
            updatedAt: serverTimestamp(),
            expiresAt,
          },
          { merge: true }
        );
        await updateDoc(doc(db, 'bookings', booking.id), {
          tripShareToken: token,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
        return token;
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not create trip share link.', 'error');
        return null;
      }
    },
    [firebaseUser, profile.displayName, pushToast]
  );

  const submitSafetyReport = useCallback(
    async (
      reportedUserId: string,
      reportedName: string,
      reason: string,
      details: string,
      bookingId?: string
    ) => {
      if (!firebaseUser?.emailVerified) {
        pushToast('Please sign in to submit a report.', 'error');
        return;
      }
      const id = `rep_${Date.now()}`;
      try {
        await setDoc(doc(db, 'reports', id), {
          reporterId: firebaseUser.uid,
          reportedUserId,
          reportedName: reportedName.slice(0, 80),
          ...(bookingId ? { bookingId: bookingId.slice(0, 128) } : {}),
          reason: reason.slice(0, 100),
          details: details.trim().slice(0, 600),
          status: 'open',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        // Dispute flow: freeze partner payout on the reported booking until admin resolves it
        if (bookingId) {
          await updateDoc(doc(db, 'bookings', bookingId), {
            payoutFrozen: true,
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          await setDoc(doc(db, 'notifications', `disp_${bookingId}_${Date.now()}`.slice(0, 120)), {
            userId: 'admin',
            title: 'Dispute opened — payout frozen',
            message: `Report filed on booking ${bookingId} (${reason}). Partner payout is frozen until resolved.`.slice(0, 400),
            type: 'dispute_freeze',
            read: false,
            createdAt: serverTimestamp(),
          }).catch(() => {});
        }
        pushToast(
          bookingId
            ? 'Report submitted. Partner payout is frozen pending admin review.'
            : 'Safety report submitted confidentially.',
          'success'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `reports/${id}`);
      }
    },
    [firebaseUser, pushToast]
  );

  const blockUser = useCallback(
    (userId: string, name: string) => {
      setProfile((prev) => ({
        ...prev,
        blockedUserIds: Array.from(new Set([...(prev.blockedUserIds ?? []), userId])),
      }));
      pushToast(`${name} has been hidden from your feed.`, 'info');
    },
    [pushToast]
  );

  const submitIdVerification = useCallback(
    async (docType: IdVerification['docType'], file: File | null, fallbackName?: string) => {
      if (!firebaseUser?.emailVerified) {
        pushToast('Please sign in to submit ID verification.', 'error');
        return;
      }
      let fileUrl = '';
      if (file) {
        try {
          fileUrl = await uploadVerificationFile(firebaseUser.uid, file);
        } catch (err) {
          pushToast(err instanceof Error ? err.message : 'Storage upload failed.', 'warning');
        }
      }
      const id = `ver_${Date.now()}`;
      try {
        await setDoc(doc(db, 'verifications', id), {
          userId: firebaseUser.uid,
          userName: profile.displayName.slice(0, 80),
          docType,
          fileName: (file?.name || fallbackName || `${docType}_document.jpg`).slice(0, 140),
          fileUrl,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setProfile((prev) => ({ ...prev, idVerificationStatus: 'pending' }));
        pushToast('ID submitted for admin verification.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `verifications/${id}`);
      }
    },
    [firebaseUser, profile.displayName, pushToast]
  );

  const triggerSosAlert = useCallback(
    async (coords?: { latitude: number; longitude: number }, bookingId?: string): Promise<SosAlert> => {
      const mapsUrl = coords
        ? `https://maps.google.com/?q=${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`
        : undefined;
      const activeBkId =
        bookingId ||
        bookings.find((b) => ['confirmed', 'accepted'].includes(b.status))?.id ||
        '';
      const nowIso = new Date().toISOString();
      const safePhoto =
        profile.photoUrl && profile.photoUrl.length <= 2000 ? profile.photoUrl : '';
      const initialTrail: SosTrailPoint[] = coords
        ? [{ lat: Number(coords.latitude.toFixed(6)), lng: Number(coords.longitude.toFixed(6)) }]
        : [];

      const scopeId = firebaseUser?.uid || profile.uid || 'guest';
      // SOS must NEVER be limited or blocked.
      const sosCaptcha = await executeRecaptchaToken('sos_alert');
      const flaggedReasons: string[] = [];
      if (sosCaptcha.flagged) flaggedReasons.push('Bot check flagged');

      const alert: SosAlert = {
        id: `sos_${Date.now()}`,
        userId: scopeId,
        userName: profile.displayName || 'VeloPal User',
        userRole: profile.role,
        userPhone: profile.phone || '',
        userPhotoUrl: safePhoto || undefined,
        userVerified: effectivePartnerStatus === 'approved',
        bookingId: activeBkId || undefined,
        contactName: profile.emergencyContactName || 'Emergency Contact',
        contactPhone: profile.emergencyContactPhone || '112',
        latitude: coords?.latitude,
        longitude: coords?.longitude,
        mapsUrl,
        locationUpdatedAt: coords ? nowIso : undefined,
        locationDenied: !coords,
        trail: initialTrail,
        rateLimitFlagged: false,
        botFlagged: sosCaptcha.flagged,
        flaggedReason: flaggedReasons.join(' · ') || undefined,
        status: 'active',
        createdAt: nowIso,
      };
      setSosAlerts((prev) => [alert, ...prev]);

      if (firebaseUser) {
        try {
          await setDoc(doc(db, 'sos_alerts', alert.id), {
            userId: firebaseUser.uid,
            userName: alert.userName.slice(0, 80),
            userRole: alert.userRole,
            userPhone: alert.userPhone.slice(0, 24),
            ...(safePhoto ? { userPhotoUrl: safePhoto } : {}),
            userVerified: effectivePartnerStatus === 'approved',
            ...(activeBkId ? { bookingId: activeBkId.slice(0, 80) } : {}),
            contactName: alert.contactName.slice(0, 80),
            contactPhone: alert.contactPhone.slice(0, 24),
            ...(coords
              ? {
                  latitude: coords.latitude,
                  longitude: coords.longitude,
                  mapsUrl,
                  locationUpdatedAt: serverTimestamp(),
                  locationDenied: false,
                  trail: initialTrail,
                }
              : {
                  locationDenied: true,
                }),
            rateLimitFlagged: false,
            botFlagged: sosCaptcha.flagged,
            ...(flaggedReasons.length > 0 ? { flaggedReason: flaggedReasons.join(' · ').slice(0, 180) } : {}),
            status: 'active',
            createdAt: serverTimestamp(),
          });
          trackFirestoreOp('write', 1);
        } catch (err) {
          console.warn('Could not persist SOS alert to sos_alerts:', err);
        }
      }

      // Free EmailJS fallback alert to admin email (no-op unless placeholder keys replaced)
      sendSosEmailFallback(alert).catch(() => {});
      pushToast('SOS alert sent to admin with live location!', 'warning');
      return alert;
    },
    [firebaseUser, profile, bookings, effectivePartnerStatus, pushToast]
  );

  const updateSosLocation = useCallback(
    async (
      alertId: string,
      payload: { latitude: number; longitude: number } | { denied: true }
    ) => {
      const nowIso = new Date().toISOString();
      if ('denied' in payload) {
        setSosAlerts((prev) =>
          prev.map((a) =>
            a.id === alertId ? { ...a, locationDenied: true, locationUpdatedAt: nowIso } : a
          )
        );
        if (firebaseUser) {
          await updateDoc(doc(db, 'sos_alerts', alertId), {
            locationDenied: true,
            locationUpdatedAt: serverTimestamp(),
          }).catch(() => {});
        }
        return;
      }

      const mapsUrl = `https://maps.google.com/?q=${payload.latitude.toFixed(6)},${payload.longitude.toFixed(6)}`;
      const existing = sosAlerts.find((a) => a.id === alertId);
      const nextTrail = appendSosTrailPoint(existing?.trail, {
        lat: payload.latitude,
        lng: payload.longitude,
      });

      setSosAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId
            ? {
                ...a,
                latitude: payload.latitude,
                longitude: payload.longitude,
                mapsUrl,
                locationDenied: false,
                locationUpdatedAt: nowIso,
                trail: nextTrail,
              }
            : a
        )
      );

      if (firebaseUser) {
        await updateDoc(doc(db, 'sos_alerts', alertId), {
          latitude: payload.latitude,
          longitude: payload.longitude,
          mapsUrl,
          locationDenied: false,
          locationUpdatedAt: serverTimestamp(),
          trail: nextTrail,
        }).catch(() => {});
      }
    },
    [firebaseUser, sosAlerts]
  );

  // ---- STRICT ADMIN-ONLY MUTATIONS ----
  const assertAdmin = () => {
    if (!isAdmin) {
      pushToast('Unauthorized: admin access required.', 'error');
      return false;
    }
    return true;
  };

  const syncPartnerWallet = async (partnerUid: string, nextBookings: Booking[], nextPayouts: PayoutRequest[]) => {
    const stats = calculatePartnerStats(partnerUid, nextBookings, nextPayouts, reviews);
    try {
      await setDoc(doc(db, 'wallets', partnerUid), {
        userId: partnerUid,
        totalEarned: stats.totalEarnings,
        pendingPayout: stats.pendingPayout,
        paidPayout: stats.paidPayout,
        availableBalance: stats.availableBalance,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Wallet ledger mirrors live bookings; non-fatal if companion has no bookings yet
    }
  };

  const createPartnerNotification = async (
    targetUserId: string,
    title: string,
    message: string,
    type: AppNotification['type'],
    reason = ''
  ) => {
    const id = `notif_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      await setDoc(doc(db, 'notifications', id), {
        userId: targetUserId,
        title: title.slice(0, 120),
        message: message.slice(0, 400),
        type,
        ...(reason.trim() ? { reason: reason.trim().slice(0, 400) } : {}),
        read: false,
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal
    }
  };

  const adminApproveCompanion = useCallback(
    async (companionId: string, status: 'approved' | 'rejected', reason = '') => {
      if (!assertAdmin()) return;
      const target = companions.find((c) => c.id === companionId);
      const cleanReason = reason.trim().slice(0, 400);
      try {
        await updateDoc(doc(db, 'companions', companionId), {
          approvalStatus: status,
          verified: status === 'approved',
          rejectionReason: status === 'rejected' ? cleanReason : '',
          updatedAt: serverTimestamp(),
        });
        if (target?.ownerId) {
          await updateDoc(doc(db, 'users', target.ownerId), {
            partnerStatus: status,
            partnerRejectionReason: status === 'rejected' ? cleanReason : '',
            idVerificationStatus: status === 'approved' ? 'verified' : 'rejected',
            updatedAt: serverTimestamp(),
          }).catch(() => {});
          const kycRef = doc(db, 'partnerKyc', `kyc_${target.ownerId}`);
          const kycSnap = await getDoc(kycRef);
          if (kycSnap.exists()) {
            await updateDoc(kycRef, {
              status,
              rejectionReason: status === 'rejected' ? cleanReason : '',
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
          await createPartnerNotification(
            target.ownerId,
            status === 'approved' ? 'Partner listing approved' : 'Partner approval revoked',
            status === 'approved'
              ? 'Your verification is approved. Partner features are unlocked.'
              : cleanReason
                ? `Your partner approval was suspended: ${cleanReason}`
                : 'Your partner approval was suspended by the administrator. Partner features are now locked.',
            status === 'approved' ? 'kyc_approved' : 'kyc_revoked',
            status === 'rejected' ? cleanReason : ''
          );
          if (status === 'rejected') {
            const affected = bookings.filter(
              (b) =>
                b.companionOwnerId === target.ownerId &&
                ['pending', 'accepted', 'confirmed'].includes(b.status)
            );
            for (const bk of affected) {
              await createPartnerNotification(
                bk.customerId,
                'Partner temporarily unavailable',
                `Partner ${target.name} is no longer available for booking ${bk.id}. You can cancel for a 100% refund request.`,
                'partner_unavailable',
                cleanReason
              );
            }
          }
        }
        pushToast(
          status === 'approved'
            ? 'Partner approved and live.'
            : 'Partner suspended & features locked immediately.',
          status === 'approved' ? 'success' : 'warning'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `companions/${companionId}`);
      }
    },
    [isAdmin, companions, bookings, pushToast]
  );

  const adminUpdateRefund = useCallback(
    async (
      refundId: string,
      status: RefundStatus,
      options?: { refundUtr?: string; adminNote?: string; reverseWallet?: boolean }
    ): Promise<boolean> => {
      if (!assertAdmin()) return false;
      const refund = refunds.find((r) => r.id === refundId);
      if (!refund) return false;
      try {
        const batch = writeBatch(db);
        const shouldReverse = Boolean(options?.reverseWallet && !refund.walletReversed && refund.amount > 0);
        batch.update(doc(db, 'refunds', refundId), {
          status,
          ...(options?.refundUtr ? { refundUtr: options.refundUtr.trim().slice(0, 40) } : {}),
          ...(options?.adminNote ? { adminNote: options.adminNote.trim().slice(0, 300) } : {}),
          walletReversed: refund.walletReversed || shouldReverse,
          updatedAt: serverTimestamp(),
        });

        if (shouldReverse && refund.partnerOwnerId) {
          const wRef = doc(db, 'wallets', refund.partnerOwnerId);
          const wSnap = await getDoc(wRef);
          if (wSnap.exists()) {
            const w = wSnap.data() as Record<string, unknown>;
            const revAmt = Math.round(refund.amount * (1 - APP_CONFIG.platformCommissionRate));
            const curTotal = Number(w.totalEarned || 0);
            const curPending = Number(w.pendingPayout || 0);
            const curAvail = Number(w.availableBalance || 0);
            batch.update(wRef, {
              totalEarned: Math.max(0, curTotal - revAmt),
              pendingPayout: Math.max(0, curPending - revAmt),
              availableBalance: Math.max(0, curAvail - revAmt),
              updatedAt: serverTimestamp(),
            });
          }
        }

        if (status === 'refunded' || status === 'rejected') {
          batch.update(doc(db, 'bookings', refund.bookingId), {
            payoutFrozen: false,
            updatedAt: serverTimestamp(),
          });
        }

        await batch.commit();
        await createPartnerNotification(
          refund.customerId,
          `Refund ${status}`,
          `Your refund request of ₹${refund.amount} for booking ${refund.bookingId} is now ${status}.${options?.refundUtr ? ` UTR: ${options.refundUtr}` : ''}`,
          'refund_updated',
          options?.adminNote || ''
        );
        pushToast(`Refund marked as ${status}.`, 'success');
        return true;
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Could not update refund.', 'error');
        return false;
      }
    },
    [isAdmin, refunds, pushToast]
  );

  const adminClearErrorLogs = useCallback(async () => {
    if (!assertAdmin()) return;
    try {
      const batch = writeBatch(db);
      for (const entry of errorLogs.slice(0, 100)) {
        batch.delete(doc(db, 'error_logs', entry.id));
      }
      await batch.commit();
      setErrorLogs([]);
      pushToast('Error logs cleared.', 'success');
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Could not clear error logs.', 'error');
    }
  }, [isAdmin, errorLogs, pushToast]);

  const adminReviewPartnerKyc = useCallback(
    async (kycId: string, status: 'approved' | 'rejected', reason = '') => {
      if (!assertAdmin()) return;
      const cleanReason = reason.trim().slice(0, 400);
      if (status === 'rejected' && !cleanReason) {
        pushToast('Please enter a rejection reason before rejecting.', 'error');
        return;
      }
      const target = partnerKycList.find((k) => k.id === kycId);
      const wasApproved = target?.status === 'approved';
      const approvedVerifiedName = target ? target.userName.trim().slice(0, 80) : '';
      try {
        await updateDoc(doc(db, 'partnerKyc', kycId), {
          status,
          ...(status === 'approved' && approvedVerifiedName ? { verifiedName: approvedVerifiedName } : {}),
          rejectionReason: status === 'rejected' ? cleanReason : '',
          updatedAt: serverTimestamp(),
        });
        if (target) {
          await updateDoc(doc(db, 'users', target.userId), {
            partnerStatus: status,
            ...(status === 'approved' && approvedVerifiedName ? { verifiedName: approvedVerifiedName } : {}),
            partnerRejectionReason: status === 'rejected' ? cleanReason : '',
            idVerificationStatus: status === 'approved' ? 'verified' : 'rejected',
            updatedAt: serverTimestamp(),
          });
          await setDoc(
            doc(db, 'partners', target.userId),
            {
              uid: target.userId,
              name: target.userName.trim().slice(0, 80),
              district: target.district,
              city: target.city,
              area: '',
              approvalStatus: status,
              ...(status === 'approved' && approvedVerifiedName ? { verifiedName: approvedVerifiedName } : {}),
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          ).catch(() => {});
          const compRef = doc(db, 'companions', `comp_${target.userId}`);
          const compSnap = await getDoc(compRef);
          if (compSnap.exists()) {
            await updateDoc(compRef, {
              approvalStatus: status,
              verified: status === 'approved',
              ...(status === 'approved' && approvedVerifiedName ? { verifiedName: approvedVerifiedName } : {}),
              rejectionReason: status === 'rejected' ? cleanReason : '',
              updatedAt: serverTimestamp(),
            });
          }
          await createPartnerNotification(
            target.userId,
            status === 'approved'
              ? 'Verification Approved'
              : wasApproved
                ? 'Verification Revoked'
                : 'Verification Rejected',
            status === 'approved'
              ? 'Your verification is approved. Partner features are unlocked.'
              : `Your verification was ${wasApproved ? 'revoked' : 'rejected'}: ${cleanReason}`,
            status === 'approved' ? 'kyc_approved' : wasApproved ? 'kyc_revoked' : 'kyc_rejected',
            status === 'rejected' ? cleanReason : ''
          );
          await markVerificationVideosReviewed(target.userId);
        }
        pushToast(
          status === 'approved'
            ? 'Partner approved & verifiedName locked! Notification sent.'
            : wasApproved
              ? 'Partner approval revoked & features locked. Notification sent.'
              : 'Partner verification rejected with reason. Notification sent.',
          status === 'approved' ? 'success' : 'warning'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `partnerKyc/${kycId}`);
      }
    },
    [isAdmin, partnerKycList, pushToast]
  );

  const adminReviewPartnerUpi = useCallback(
    async (partnerUid: string, approve: boolean, reason = '') => {
      if (!assertAdmin()) return;
      const payoutDoc = allPartnerPayouts[partnerUid];
      if (!payoutDoc) {
        pushToast('Partner has not added a payout UPI yet.', 'warning');
        return;
      }
      const cleanReason = reason.trim().slice(0, 300);
      if (!approve && !cleanReason) {
        pushToast('Enter a rejection reason for the partner.', 'error');
        return;
      }
      const userDoc = adminUsers.find((u) => u.uid === partnerUid);
      const kycDoc = partnerKycList.find((k) => k.userId === partnerUid);
      const compDoc = companions.find((c) => c.ownerId === partnerUid);
      const verifiedName =
        userDoc?.verifiedName ||
        kycDoc?.verifiedName ||
        compDoc?.verifiedName ||
        (kycDoc?.status === 'approved' ? kycDoc.userName : userDoc?.displayName) ||
        '';
      const match = evaluateUpiNameMatch(verifiedName, payoutDoc.holderName);

      try {
        await updateDoc(doc(db, 'partners', partnerUid, 'payout', 'default'), {
          nameMatch: match.status,
          nameMatchScore: match.score,
          upiApprovalStatus: approve ? 'approved' : 'rejected',
          upiRejectionReason: approve ? '' : cleanReason,
          upiReviewedUpiId: payoutDoc.upiId,
          upiReviewedHolderName: payoutDoc.holderName,
          upiReviewedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        await createPartnerNotification(
          partnerUid,
          approve ? 'Payout UPI Verified' : 'Payout UPI Rejected',
          approve
            ? `Your payout UPI (${payoutDoc.upiId}) is verified in your name. Withdrawals are active.`
            : `Your payout UPI (${payoutDoc.upiId}) was rejected: ${cleanReason}. Please add a UPI ID registered in your own verified name.`,
          'info',
          approve ? '' : cleanReason
        );

        pushToast(
          approve ? 'Payout UPI approved!' : 'Payout UPI rejected & partner notified.',
          approve ? 'success' : 'warning'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `partners/${partnerUid}/payout/default`);
      }
    },
    [isAdmin, allPartnerPayouts, adminUsers, partnerKycList, companions, pushToast]
  );



  const adminConfirmPayment = useCallback(
    async (bookingId: string, approve: boolean, reason = '') => {
      if (!assertAdmin()) return;
      const target = bookings.find((b) => b.id === bookingId);
      const payRecord = paymentRecords.find((p) => p.bookingId === bookingId);
      const cleanReason = reason.trim().slice(0, 300);
      try {
        await updateDoc(doc(db, 'bookings', bookingId), {
          paymentStatus: approve ? 'confirmed' : 'rejected',
          status: approve ? 'confirmed' : target?.status || 'accepted',
          paymentRejectionReason: !approve ? cleanReason : '',
          updatedAt: serverTimestamp(),
        });
        // Keep payments/{bookingId} in sync with admin decision without overwriting submittedAt
        try {
          if (payRecord) {
            await updateDoc(doc(db, 'payments', bookingId), {
              status: approve ? 'approved' : 'rejected',
              rejectionReason: approve ? '' : cleanReason,
              reviewedAt: serverTimestamp(),
              reviewedBy: (firebaseUser?.email || 'admin').slice(0, 160),
            });
          } else {
            await setDoc(
              doc(db, 'payments', bookingId),
              {
                bookingId,
                customerId: target?.customerId || '',
                customerName: target?.customerName || 'Customer',
                customerPhone: '',
                partnerId: target?.companionId || '',
                partnerOwnerId: target?.companionOwnerId || '',
                partnerName: target?.companionName || 'Partner',
                bookingDate: target?.date || '',
                bookingTimeSlot: target?.timeSlot || '',
                amount: Math.max(100, Number(target?.totalAmount || 100)),
                platformFee: Number(target?.commissionAmount ?? 0),
                partnerEarning: Number(target?.companionPayout ?? 0),
                utr: target?.utrNumber || '',
                screenshotRef: target?.paymentScreenshotUrl || '',
                status: approve ? 'approved' : 'rejected',
                rejectionReason: approve ? '' : cleanReason,
                reviewedAt: serverTimestamp(),
                reviewedBy: (firebaseUser?.email || 'admin').slice(0, 160),
                submittedAt: serverTimestamp(),
              },
              { merge: true }
            );
          }
        } catch {
          // Non-fatal if payment doc was legacy or missing optional fields
        }

        if (approve && target) {
          const companionBookings = bookings.filter(
            (b) => b.companionId === target.companionId && (b.paymentStatus === 'confirmed' || b.id === bookingId)
          ).length;
          try {
            await updateDoc(doc(db, 'companions', target.companionId), {
              totalBookings: companionBookings,
              updatedAt: serverTimestamp(),
            });
          } catch {
            // Non-fatal
          }
          const updatedBookings = bookings.map((b) =>
            b.id === bookingId ? { ...b, paymentStatus: 'confirmed' as const, status: 'confirmed' as const } : b
          );
          await syncPartnerWallet(target.companionOwnerId, updatedBookings, payouts);
          await createPartnerNotification(
            target.companionOwnerId,
            'Payment Confirmed',
            `Payment of ₹${target.totalAmount} for booking with ${target.customerName} is confirmed. 85% (₹${target.companionPayout}) credited.`,
            'info'
          );
          await createPartnerNotification(
            target.customerId,
            'Booking Confirmed',
            `Your payment of ₹${target.totalAmount} for ${target.companionName} is confirmed.`,
            'info'
          );
        } else if (!approve && target) {
          await createPartnerNotification(
            target.customerId,
            'Payment Rejected',
            cleanReason
              ? `Payment for ${target.companionName} was rejected: ${cleanReason}`
              : `Payment for ${target.companionName} was rejected. Please resubmit valid UTR.`,
            'info',
            cleanReason
          );
        }
        pushToast(
          approve ? 'Payment approved! Booking confirmed & partner credited 85%.' : 'Payment rejected.',
          approve ? 'success' : 'warning'
        );
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `bookings/${bookingId}`);
      }
    },
    [isAdmin, bookings, paymentRecords, payouts, reviews, firebaseUser?.email, pushToast]
  );

  const adminResolveReport = useCallback(
    async (reportId: string, status: SafetyReport['status']) => {
      if (!assertAdmin()) return;
      try {
        await updateDoc(doc(db, 'reports', reportId), {
          status,
          updatedAt: serverTimestamp(),
        });
        pushToast(`Report marked ${status}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `reports/${reportId}`);
      }
    },
    [isAdmin, pushToast]
  );

  const adminProcessPayout = useCallback(
    async (payoutId: string, status: 'paid' | 'rejected', utrNumber?: string) => {
      if (!assertAdmin()) return;
      const target = payouts.find((p) => p.id === payoutId);
      const cleanUtr = (utrNumber || '').trim().slice(0, 40);
      try {
        const patch: Record<string, unknown> = {
          status,
          updatedAt: serverTimestamp(),
        };
        if (status === 'paid') {
          if (cleanUtr) patch.utrNumber = cleanUtr;
          patch.paidAt = serverTimestamp();
        }
        await updateDoc(doc(db, 'payouts', payoutId), patch);
        if (target) {
          const nextPayouts = payouts.map((p) =>
            p.id === payoutId ? { ...p, status, utrNumber: cleanUtr || p.utrNumber } : p
          );
          await syncPartnerWallet(target.companionOwnerId, bookings, nextPayouts);
          if (status === 'paid') {
            await createPartnerNotification(
              target.companionOwnerId,
              'Payout Paid',
              `₹${target.amount} has been transferred to ${target.upiId}${cleanUtr ? ` (UTR: ${cleanUtr})` : ''}.`,
              'payout_paid'
            );
          }
        }
        pushToast(status === 'paid' ? 'Payout marked as paid & partner notified.' : 'Payout rejected.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `payouts/${payoutId}`);
      }
    },
    [isAdmin, payouts, bookings, reviews, pushToast]
  );

  const adminSetUserBlocked = useCallback(
    async (userId: string, blocked: boolean) => {
      if (!assertAdmin()) return;
      try {
        await updateDoc(doc(db, 'users', userId), {
          isBlocked: blocked,
          blocked,
          updatedAt: serverTimestamp(),
        });
        pushToast(blocked ? 'User blocked.' : 'User unblocked.', 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
      }
    },
    [isAdmin, pushToast]
  );

  const adminReviewVerification = useCallback(
    async (verificationId: string, status: 'approved' | 'rejected', reason = '') => {
      if (!assertAdmin()) return;
      const target = verifications.find((v) => v.id === verificationId);
      try {
        await updateDoc(doc(db, 'verifications', verificationId), {
          status,
          rejectionReason: status === 'rejected' ? reason.trim().slice(0, 400) : '',
          updatedAt: serverTimestamp(),
        });
        if (target) {
          await updateDoc(doc(db, 'users', target.userId), {
            idVerificationStatus: status === 'approved' ? 'verified' : 'rejected',
            updatedAt: serverTimestamp(),
          });
          const compRef = doc(db, 'companions', `comp_${target.userId}`);
          const compSnap = await getDoc(compRef);
          if (compSnap.exists()) {
            const partnerReviews = reviews.filter((r) => r.targetUserId === target.userId && r.direction === 'customer_to_companion');
            const stats = computeCompanionRating(partnerReviews);
            await updateDoc(compRef, {
              verified: status === 'approved',
              rating: stats.rating,
              reviewCount: stats.count,
              updatedAt: serverTimestamp(),
            });
          }
        }
        pushToast(`ID verification ${status}.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `verifications/${verificationId}`);
      }
    },
    [isAdmin, verifications, reviews, pushToast]
  );

  const adminUpdateRateLimits = useCallback(
    async (minHourlyRate: number, maxHourlyRate: number) => {
      if (!assertAdmin()) return;
      if (minHourlyRate < 100 || maxHourlyRate < minHourlyRate) {
        pushToast('Minimum must be ≥ ₹100 and ≤ Maximum.', 'error');
        return;
      }
      try {
        await setDoc(doc(db, 'settings', 'platform'), {
          minHourlyRate: Math.round(minHourlyRate),
          maxHourlyRate: Math.round(maxHourlyRate),
          updatedAt: serverTimestamp(),
        });
        pushToast(`Rate limits updated to ₹${minHourlyRate}–₹${maxHourlyRate}/hr.`, 'success');
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/platform');
      }
    },
    [isAdmin, pushToast]
  );

  const adminUpdatePaymentUpiId = useCallback(
    async (upiId: string, payeeName = APP_CONFIG.upi.payeeName): Promise<boolean> => {
      if (!assertAdmin()) return false;
      const check = validateUpiId(upiId);
      if (!check.valid) {
        pushToast(check.error || 'Enter a valid UPI ID.', 'error');
        return false;
      }
      const oldValue = paymentConfig.upiId || APP_CONFIG.upi.id;
      try {
        await setDoc(doc(db, 'settings', 'payment'), {
          upiId: check.normalized,
          payeeName: payeeName.trim().slice(0, 80) || 'VeloPal',
          updatedBy: firebaseUser?.email || APP_CONFIG.adminEmail,
          updatedAt: serverTimestamp(),
        });
        const logId = `upilog_${Date.now()}`;
        await setDoc(doc(db, 'paymentUpiLogs', logId), {
          oldValue: oldValue.slice(0, 100),
          newValue: check.normalized.slice(0, 100),
          changedBy: (firebaseUser?.email || APP_CONFIG.adminEmail).slice(0, 160),
          createdAt: serverTimestamp(),
        });
        pushToast(`Payment UPI ID updated to ${check.normalized}.`, 'success');
        return true;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'settings/payment');
      }
    },
    [isAdmin, firebaseUser, paymentConfig.upiId, pushToast]
  );

  const adminUpdateSosStatus = useCallback(
    async (alertId: string, status: 'acknowledged' | 'resolved', resolutionNote = '') => {
      if (!assertAdmin()) return;
      try {
        const patch: Record<string, unknown> = { status };
        if (status === 'acknowledged') patch.acknowledgedAt = serverTimestamp();
        if (status === 'resolved') {
          patch.resolvedAt = serverTimestamp();
          if (resolutionNote.trim()) {
            patch.resolutionNote = resolutionNote.trim().slice(0, 300);
          }
        }
        await updateDoc(doc(db, 'sos_alerts', alertId), patch);
        pushToast(`SOS alert marked ${status}.`, status === 'resolved' ? 'success' : 'info');
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `sos_alerts/${alertId}`);
      }
    },
    [isAdmin, pushToast]
  );

  const value: VeloPalContextValue = {
    theme,
    toggleTheme,
    reduceEffects,
    toggleReduceEffects,
    isOnline,
    pendingOfflineCount,
    firstRunDone,
    completeFirstRun,
    authReady,
    authStatus,
    lastAuthErrorCode,
    lastBookingError,
    getLastBookingError,
    clearLastBookingError,
    resendVerification,
    refreshEmailVerification,
    firebaseUser,
    profile,
    isAuthenticated,
    isAdmin,
    termsAccepted,
    termsAcceptedAt,
    termsVersion,
    acceptTermsAndAge,
    recordTermsAcceptance,
    selectedCity,
    setSelectedCity,
    platformSettings,
    paymentConfig,
    paymentUpiLogs,
    companions,
    myCompanionListing,
    myPartnerKyc,
    partnerKycList,
    myLivenessCode,
    allLivenessCodes,
    requestLivenessCode,
    uploadSelfieVideo,
    companionsLoading,
    bookings,
    messages,
    reviews,
    payouts,
    paymentRecords,
    pendingPaymentRecords: paymentRecords.filter((p) => p.status === 'pending_verification'),
    refunds,
    errorLogs,
    reports,
    verifications,
    sosAlerts,
    cityAlerts,
    notifiedCities,
    bookmarkedIds,
    toggleBookmark,
    effectivePartnerStatus,
    notifications: visibleNotifications,
    unreadNotificationCount,
    markNotificationRead,
    markNotificationsRead,
    markAllNotificationsRead,
    deleteNotifications,
    undoDeleteNotifications,
    dismissUndoDelete,
    pendingDeleteUndo,
    partnerStats,
    myPayoutUpi,
    allPartnerPayouts,
    payoutUpiLock,
    resolvedVerifiedName,
    savePartnerPayoutUpi,
    adminReviewPartnerUpi,
    adminUsers,
    adminLiveLocations,
    adminPresence,
    adminSetUserBlocked,
    updateBookingTrackingStatus,
    createTripShareLink,
    toasts,
    pushToast,
    dismissToast,
    signInGoogle,
    loginEmail,
    registerEmail,
    signOutUser,
    switchRole,
    updateProfileInfo,
    saveCompanionListing,
    togglePartnerAvailability,
    updatePartnerHourlyRate,
    submitPartnerKyc,
    subscribeCityAlert,
    createBooking,
    updateBookingStatus,
    cancelBookingWithRefund,
    loadCompanionFullPhoto,
    submitBookingPayment,
    recordVerifiedRazorpayPayment,
    sendChatMessage,
    submitReview,
    requestPayout,
    submitSafetyReport,
    blockUser,
    submitIdVerification,
    triggerSosAlert,
    updateSosLocation,
    adminApproveCompanion,
    adminReviewPartnerKyc,
    adminConfirmPayment,
    adminUpdateRefund,
    adminClearErrorLogs,
    adminResolveReport,
    adminProcessPayout,
    adminReviewVerification,
    adminUpdateRateLimits,
    adminUpdatePaymentUpiId,
    adminUpdateSosStatus,
  };

  return <VeloPalContext.Provider value={value}>{children}</VeloPalContext.Provider>;
}

export function useVeloPal() {
  const ctx = useContext(VeloPalContext);
  if (!ctx) throw new Error('useVeloPal must be used within VeloPalProvider');
  return ctx;
}
