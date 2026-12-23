export type UserRole = 'customer' | 'companion';

export type TabId = 'home' | 'search' | 'bookings' | 'chat' | 'profile';

export type ProfileSubPage =
  | 'menu'
  | 'partner_dashboard'
  | 'wallet'
  | 'edit_listing'
  | 'id_verification'
  | 'terms'
  | 'emergency_contact';

export type AdminPageId =
  | 'catalog'
  | 'verification'
  | 'payments'
  | 'refunds'
  | 'payouts'
  | 'bookings'
  | 'users'
  | 'sos_reports'
  | 'active_meets'
  | 'error_logs'
  | 'self_check'
  | 'settings';

export type TrackingMeetStatus = 'idle' | 'arrived' | 'in_meet' | 'finished';

export type BookingStatus =
  | 'pending'
  | 'accepted'
  | 'declined'
  | 'confirmed'
  | 'completed'
  | 'cancelled';

export type PaymentStatus = 'unpaid' | 'submitted' | 'confirmed' | 'rejected';

export type IdVerificationStatus = 'none' | 'pending' | 'verified' | 'rejected';

export type KycSubmissionStatus = 'not_submitted' | 'pending' | 'approved' | 'rejected';

export type PaymentProviderType = 'upi_manual' | 'razorpay';

export interface PlatformSettings {
  minHourlyRate: number;
  maxHourlyRate: number;
  updatedAt?: string;
}

export interface PaymentConfig {
  upiId: string;
  payeeName: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface PaymentUpiChangeLog {
  id: string;
  oldValue: string;
  newValue: string;
  changedBy: string;
  createdAt: string;
}

export interface PartnerPayoutHistoryEntry {
  oldValue: string;
  newValue: string;
  timestamp: string;
}

export type NameMatchStatus = 'match' | 'partial' | 'mismatch';

export type UpiApprovalStatus = 'pending_review' | 'approved' | 'rejected';

export interface PartnerPayoutUpi {
  upiId: string;
  holderName: string;
  updatedAt: string;
  history: PartnerPayoutHistoryEntry[];
  nameMatch?: NameMatchStatus;
  nameMatchScore?: number;
  upiApprovalStatus?: UpiApprovalStatus;
  upiRejectionReason?: string;
  upiReviewedUpiId?: string;
  upiReviewedHolderName?: string;
  upiReviewedAt?: string;
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email?: string;
  phone?: string;
  role: UserRole;
  city: string;
  district: string;
  area?: string;
  photoUrl?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  upiId?: string;
  idVerificationStatus: IdVerificationStatus;
  partnerStatus: KycSubmissionStatus;
  verifiedName?: string;
  partnerRejectionReason?: string;
  partnerSubmittedAt?: string;
  platonicTermsAccepted: boolean;
  termsVersion?: string;
  termsAcceptedAt?: string;
  ageConfirmed: boolean;
  isAdmin?: boolean;
  isBlocked?: boolean;
  blocked?: boolean;
  blockedUserIds?: string[];
  createdAt?: string;
  updatedAt?: string;
}

export interface AppNotification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type:
    | 'kyc_approved'
    | 'kyc_rejected'
    | 'kyc_revoked'
    | 'payout_paid'
    | 'payment_submitted'
    | 'booking_cancelled'
    | 'partner_unavailable'
    | 'refund_updated'
    | 'dispute_freeze'
    | 'safety_alert'
    | 'info';
  reason?: string;
  read: boolean;
  createdAt: string;
}

export type PaymentRecordStatus = 'pending_verification' | 'approved' | 'rejected';

export interface PaymentRecord {
  bookingId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  partnerId: string;
  partnerOwnerId: string;
  partnerName: string;
  bookingDate: string;
  bookingTimeSlot: string;
  amount: number;
  platformFee: number;
  partnerEarning: number;
  utr: string;
  screenshotRef: string;
  screenshotMimeType?: string;
  status: PaymentRecordStatus;
  rejectionReason?: string;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
}

export interface CompanionProfile {
  id: string;
  ownerId: string;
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
  thumbnailUrl?: string;
  hasFullPhotoDoc?: boolean;
  facePhoto?: string;
  facePhotoUpdatedAt?: string;
  avatarGradient: string;
  rating: number;
  reviewCount: number;
  totalBookings: number;
  verified: boolean;
  verifiedName?: string;
  approvalStatus: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  responseTime: string;
  age?: number;
}

export interface PartnerLivenessCode {
  id?: string;
  userId: string;
  code: string;
  createdAt: string;
  expiresAt: string;
  used: boolean;
  usedAt?: string;
}

export interface PartnerKycSubmission {
  id: string;
  userId: string;
  userName: string;
  userEmail?: string;
  docType: 'aadhaar' | 'passport' | 'driving_license' | 'voter_id';
  idProofUrl?: string;
  idProofName?: string;
  addressProofUrl?: string;
  addressProofName?: string;
  selfieVideoUrl?: string;
  selfieVideoDurationSec?: number;
  selfieVideoUploadedAt?: string;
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
  verifiedName?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Booking {
  id: string;
  customerId: string;
  customerName: string;
  companionId: string;
  companionOwnerId: string;
  companionName: string;
  companionCity: string;
  companionDistrict: string;
  companionPhotoUrl?: string;
  activity: string;
  date: string;
  timeSlot: string;
  durationHours: number;
  meetingPlace: string;
  hourlyRate: number;
  totalAmount: number;
  commissionAmount: number;
  companionPayout: number;
  status: BookingStatus;
  paymentProvider: PaymentProviderType;
  paymentStatus: PaymentStatus;
  utrNumber?: string;
  paymentScreenshotUrl?: string;
  paymentRejectionReason?: string;
  paymentAttempts?: number;
  cancelledBy?: 'customer' | 'partner' | 'admin';
  cancellationReason?: string;
  refundRequested?: boolean;
  payoutFrozen?: boolean;
  partnerUnavailableWarning?: boolean;
  platonicConfirmed: boolean;
  trackingStatus?: TrackingMeetStatus;
  meetStartedAt?: string;
  meetEndedAt?: string;
  tripShareToken?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LiveLocationDoc {
  uid: string;
  bookingId: string;
  role: UserRole;
  displayName: string;
  photoUrl?: string;
  lat: number;
  lng: number;
  accuracy: number;
  speed?: number | null;
  status?: TrackingMeetStatus;
  updatedAt: string;
}

export interface TripShareDoc {
  token: string;
  bookingId: string;
  ownerUid: string;
  ownerName: string;
  ownerPhotoUrl?: string;
  partnerName: string;
  venueName: string;
  venueLat?: number;
  venueLng?: number;
  lat?: number;
  lng?: number;
  accuracy?: number;
  active: boolean;
  updatedAt: string;
  expiresAt: string;
}

export interface ChatMessage {
  id: string;
  bookingId: string;
  senderId: string;
  senderName: string;
  text: string;
  wasFiltered: boolean;
  createdAt: string;
}

export interface Review {
  id: string;
  bookingId: string;
  authorId: string;
  authorName: string;
  targetUserId: string;
  companionId?: string;
  rating: number;
  comment: string;
  direction: 'customer_to_companion' | 'companion_to_customer';
  createdAt: string;
}

export interface PayoutRequest {
  id: string;
  companionOwnerId: string;
  companionName: string;
  upiId: string;
  amount: number;
  status: 'requested' | 'paid' | 'rejected';
  utrNumber?: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface WalletRecord {
  userId: string;
  totalEarned: number;
  pendingPayout: number;
  paidPayout: number;
  availableBalance: number;
  updatedAt?: string;
}

export interface SafetyReport {
  id: string;
  reporterId: string;
  reportedUserId: string;
  reportedName: string;
  bookingId?: string;
  reason: string;
  details: string;
  status: 'open' | 'reviewed' | 'resolved';
  createdAt: string;
  updatedAt: string;
}

export interface IdVerification {
  id: string;
  userId: string;
  userName: string;
  docType: 'aadhaar' | 'passport' | 'driving_license' | 'voter_id';
  fileName: string;
  fileUrl?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SosTrailPoint {
  lat: number;
  lng: number;
}

export interface SosAlert {
  id: string;
  userId: string;
  userName: string;
  userRole: UserRole;
  userPhone: string;
  userPhotoUrl?: string;
  userVerified?: boolean;
  bookingId?: string;
  contactName: string;
  contactPhone: string;
  latitude?: number;
  longitude?: number;
  mapsUrl?: string;
  locationUpdatedAt?: string;
  locationDenied?: boolean;
  trail?: SosTrailPoint[];
  resolutionNote?: string;
  rateLimitFlagged?: boolean;
  botFlagged?: boolean;
  flaggedReason?: string;
  status: 'active' | 'acknowledged' | 'resolved';
  createdAt: string;
  acknowledgedAt?: string;
  resolvedAt?: string;
}

export type RefundStatus = 'requested' | 'approved' | 'refunded' | 'rejected';

export interface RefundRequest {
  id: string;
  bookingId: string;
  customerId: string;
  customerName: string;
  partnerOwnerId: string;
  partnerName: string;
  requestedBy: 'customer' | 'partner' | 'admin';
  amount: number;
  refundPercent: number;
  reason: string;
  status: RefundStatus;
  refundUtr?: string;
  walletReversed?: boolean;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ErrorLogEntry {
  id: string;
  source: 'boundary' | 'window_error' | 'unhandled_rejection' | 'upload' | 'app';
  severity: 'error' | 'warning';
  message: string;
  route: string;
  appVersion: string;
  createdAt: string;
}

export interface SelfCheckResult {
  id: string;
  label: string;
  status: 'pass' | 'fail' | 'warn';
  detail: string;
}

export interface AdminPresence {
  online: boolean;
  lastSeenAt?: string;
}

export interface CityAlert {
  id: string;
  userId: string;
  email?: string;
  city: string;
  district: string;
  createdAt: string;
}

export interface CompanionFilters {
  query: string;
  city: string;
  activity: string;
  maxPrice: number;
  minRating: number;
  availabilityDay: string;
  verifiedOnly: boolean;
}

export interface PartnerStats {
  totalBookings: number;
  completedBookings: number;
  upcomingBookings: number;
  cancelledBookings: number;
  totalEarnings: number;
  pendingPayout: number;
  paidPayout: number;
  availableBalance: number;
  averageRating: number;
  reviewCount: number;
}

export interface EarningsBucket {
  label: string;
  amount: number;
  bookingsCount: number;
}
