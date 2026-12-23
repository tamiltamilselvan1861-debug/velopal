import { motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { QRCodeSVG } from 'qrcode.react';
import {
  ArrowCounterClockwise,
  ArrowLeft,
  ArrowSquareOut,
  Bell,
  Bug,
  CalendarCheck,
  Check,
  CheckCircle,
  Copy,
  CreditCard,
  CurrencyInr,
  Gear,
  Heartbeat,
  IdentificationCard,
  MagnifyingGlass,
  MapPin,
  NavigationArrow,
  Prohibit,
  QrCode,
  ShieldCheck,
  ShieldWarning,
  Trash,
  Users,
  VideoCamera,
  Warning,
  X,
} from '@phosphor-icons/react';
import { doc, getDoc } from 'firebase/firestore';
import { APP_CONFIG, findVenueByName } from '../config/appConfig';
import { useVeloPal } from '../context/VeloPalContext';
import { getTodayHealthStats } from '../services/errorLogger';
import { appCheckStatus, db } from '../services/firebase';
import { getDomainAuthorizationStatus } from '../services/authStatus';
import type {
  AdminPageId,
  Booking,
  LiveLocationDoc,
  PartnerPayoutUpi,
  PaymentRecord,
  SelfCheckResult,
} from '../types/velopal';
import {
  formatCurrencyINR,
  formatLivenessCode,
  formatRelativeSecondsAgo,
  getTrackingWindowState,
  isLivenessChecklistComplete,
  LIVENESS_CHECKLIST_ITEMS,
  resolveUpiApprovalState,
  wasVideoUploadedAfterExpiry,
  type LivenessChecklistState,
} from '../utils/velopalLogic';
import {
  cleanupExpiredVerificationVideosForUsers,
  resolveAdminVerificationFile,
  resolveAdminVerificationVideo,
  type ResolvedAdminVideo,
} from '../services/selfieVideoService';
import {
  resolvePaymentScreenshot,
  type ResolvedPaymentScreenshot,
} from '../services/paymentProofService';
import { hasUnlockedAdminAlerts, unlockAdminEmergencyAlerts } from '../services/sosNotifier';
import { ConfettiBurst } from './ConfettiBurst';
import { HoldToConfirm, LiquidCopy, SPRING_BOUNCE } from './glass';
import { GreenVerifiedTick } from './GreenVerifiedTick';
import { VeloPalLogo } from './VeloPalLogo';

interface AdminDashboardViewProps {
  initialPage?: AdminPageId;
  onBack: () => void;
}

const ADMIN_PAGE_TITLES: Record<AdminPageId, string> = {
  catalog: 'Admin Panel',
  verification: 'Partner Verification',
  payments: 'Payment Verification',
  payouts: 'Partner Payouts',
  bookings: 'Bookings & Listings',
  users: 'Users & Access',
  sos_reports: 'SOS & Safety Reports',
  active_meets: 'Active Meets Map',
  refunds: 'Refunds & Disputes',
  error_logs: 'Error Logs',
  self_check: 'System Self-Check',
  settings: 'Platform Settings',
};

export function AdminDashboardView({ initialPage = 'catalog', onBack }: AdminDashboardViewProps) {
  const {
    isAdmin,
    authStatus,
    lastAuthErrorCode,
    partnerKycList,
    allLivenessCodes,
    companions,
    bookings,
    paymentRecords,
    reports,
    payouts,
    refunds,
    errorLogs,
    sosAlerts,
    cityAlerts,
    adminUsers,
    adminLiveLocations,
    allPartnerPayouts,
    platformSettings,
    paymentConfig,
    paymentUpiLogs,
    adminReviewPartnerKyc,
    adminReviewPartnerUpi,
    adminApproveCompanion,
    adminConfirmPayment,
    adminUpdateRefund,
    adminClearErrorLogs,
    adminResolveReport,
    adminProcessPayout,
    adminSetUserBlocked,
    adminUpdateRateLimits,
    adminUpdatePaymentUpiId,
    adminUpdateSosStatus,
    pushToast,
  } = useVeloPal();

  const [page, setPage] = useState<AdminPageId>(initialPage);
  const [selectedKycId, setSelectedKycId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>(
    initialPage === 'payments' ? 'pending_verification' : 'all'
  );
  const [paymentRejectReasons, setPaymentRejectReasons] = useState<Record<string, string>>({});
  const [refundUtrDrafts, setRefundUtrDrafts] = useState<Record<string, string>>({});
  const [refundReverseWallet, setRefundReverseWallet] = useState<Record<string, boolean>>({});
  const [selfCheckResults, setSelfCheckResults] = useState<SelfCheckResult[]>([]);
  const [runningSelfCheck, setRunningSelfCheck] = useState(false);
  const [zoomedProofUrl, setZoomedProofUrl] = useState<string | null>(null);
  const [paymentApprovedBurst, setPaymentApprovedBurst] = useState(false);

  const [rejectReasons, setRejectReasons] = useState<Record<string, string>>({});
  const [upiRejectReasons, setUpiRejectReasons] = useState<Record<string, string>>({});
  const [payoutChecklistConfirmed, setPayoutChecklistConfirmed] = useState<Record<string, boolean>>({});
  const [alertsUnlocked, setAlertsUnlocked] = useState(() => hasUnlockedAdminAlerts());
  const [checklists, setChecklists] = useState<Record<string, LivenessChecklistState>>({});
  const [payoutUtrs, setPayoutUtrs] = useState<Record<string, string>>({});
  const [minRate, setMinRate] = useState(String(platformSettings.minHourlyRate));
  const [maxRate, setMaxRate] = useState(String(platformSettings.maxHourlyRate));
  const [newUpiId, setNewUpiId] = useState(paymentConfig.upiId);
  const [newPayeeName, setNewPayeeName] = useState(paymentConfig.payeeName);
  const [confirmingUpi, setConfirmingUpi] = useState(false);
  const [resolvedKycVideo, setResolvedKycVideo] = useState<ResolvedAdminVideo | null>(null);
  const [kycVideoLoading, setKycVideoLoading] = useState(false);
  const [kycVideoError, setKycVideoError] = useState(false);
  const kycVideoObjectUrlRef = useRef<string | null>(null);
  const [resolvedIdProof, setResolvedIdProof] = useState<ResolvedAdminVideo | null>(null);
  const [idProofLoading, setIdProofLoading] = useState(false);
  const [idProofError, setIdProofError] = useState(false);
  const idProofObjectUrlRef = useRef<string | null>(null);
  const [resolvedAddrProof, setResolvedAddrProof] = useState<ResolvedAdminVideo | null>(null);
  const [addrProofLoading, setAddrProofLoading] = useState(false);
  const [addrProofError, setAddrProofError] = useState(false);
  const addrProofObjectUrlRef = useRef<string | null>(null);
  const cleanedExpiredRef = useRef(false);

  // Sync browser back button through catalog -> category page -> detail page
  useEffect(() => {
    const onPopState = (ev: PopStateEvent) => {
      const state = ev.state as { adminPage?: AdminPageId; kycId?: string | null } | null;
      if (state?.adminPage) {
        setPage(state.adminPage);
        setSelectedKycId(state.kycId ?? null);
        setSearchQuery('');
        setStatusFilter('all');
      } else if (selectedKycId) {
        setSelectedKycId(null);
      } else if (page !== 'catalog') {
        setPage('catalog');
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [page, selectedKycId]);

  const navigateTo = (nextPage: AdminPageId, nextKycId: string | null = null) => {
    setPage(nextPage);
    setSelectedKycId(nextKycId);
    setSearchQuery('');
    setStatusFilter(nextPage === 'payments' ? 'pending_verification' : 'all');
    try {
      window.history.pushState({ adminPage: nextPage, kycId: nextKycId }, '');
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackStep = () => {
    if (selectedKycId) {
      setSelectedKycId(null);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (page !== 'catalog') {
      setPage('catalog');
      setSearchQuery('');
      setStatusFilter('all');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    onBack();
  };

  useEffect(() => {
    setMinRate(String(platformSettings.minHourlyRate));
    setMaxRate(String(platformSettings.maxHourlyRate));
  }, [platformSettings.minHourlyRate, platformSettings.maxHourlyRate]);

  useEffect(() => {
    setNewUpiId(paymentConfig.upiId);
    setNewPayeeName(paymentConfig.payeeName);
  }, [paymentConfig.upiId, paymentConfig.payeeName]);

  useEffect(() => {
    if (!isAdmin) onBack();
  }, [isAdmin, onBack]);

  const totalGmv = useMemo(() => bookings.reduce((sum, b) => sum + b.totalAmount, 0), [bookings]);
  const totalCommission = useMemo(
    () =>
      bookings
        .filter((b) => b.paymentStatus === 'confirmed')
        .reduce((sum, b) => sum + b.commissionAmount, 0),
    [bookings]
  );

  const pendingKyc = useMemo(
    () => partnerKycList.filter((k) => k.status === 'pending'),
    [partnerKycList]
  );
  // Merge real-time payments/{bookingId} records with any legacy bookings that submitted proof before payments/ existed
  const mergedPayments = useMemo<PaymentRecord[]>(() => {
    const byBookingId = new Map<string, PaymentRecord>();
    for (const p of paymentRecords) {
      byBookingId.set(p.bookingId, p);
    }
    for (const b of bookings) {
      if (byBookingId.has(b.id)) continue;
      if (b.paymentStatus === 'unpaid') continue;
      const custUser = adminUsers.find((u) => u.uid === b.customerId);
      const status: PaymentRecord['status'] =
        b.paymentStatus === 'confirmed'
          ? 'approved'
          : b.paymentStatus === 'rejected'
            ? 'rejected'
            : 'pending_verification';
      byBookingId.set(b.id, {
        bookingId: b.id,
        customerId: b.customerId,
        customerName: b.customerName,
        customerPhone: custUser?.phone || '',
        partnerId: b.companionId,
        partnerOwnerId: b.companionOwnerId,
        partnerName: b.companionName,
        bookingDate: b.date,
        bookingTimeSlot: b.timeSlot,
        amount: b.totalAmount,
        platformFee: b.commissionAmount,
        partnerEarning: b.companionPayout,
        utr: b.utrNumber || '',
        screenshotRef: b.paymentScreenshotUrl || '',
        status,
        rejectionReason: b.paymentRejectionReason,
        submittedAt: b.updatedAt || b.createdAt,
      });
    }
    return Array.from(byBookingId.values()).sort((a, b) =>
      b.submittedAt.localeCompare(a.submittedAt)
    );
  }, [paymentRecords, bookings, adminUsers]);

  const pendingPayments = useMemo(
    () => mergedPayments.filter((p) => p.status === 'pending_verification'),
    [mergedPayments]
  );
  const approvedPayments = useMemo(
    () => mergedPayments.filter((p) => p.status === 'approved'),
    [mergedPayments]
  );
  const rejectedPayments = useMemo(
    () => mergedPayments.filter((p) => p.status === 'rejected'),
    [mergedPayments]
  );
  const requestedPayouts = useMemo(
    () => payouts.filter((p) => p.status === 'requested'),
    [payouts]
  );
  const activeSos = useMemo(() => sosAlerts.filter((s) => s.status === 'active'), [sosAlerts]);
  const openReports = useMemo(() => reports.filter((r) => r.status !== 'resolved'), [reports]);
  const activeConfirmedMeets = useMemo(
    () =>
      bookings.filter(
        (b) => b.status === 'confirmed' && b.trackingStatus !== 'finished'
      ),
    [bookings]
  );

  if (!isAdmin) return null;

  const toggleCheck = (kycId: string, key: keyof LivenessChecklistState) => {
    setChecklists((prev) => {
      const curr = prev[kycId] ?? {
        faceMatchesId: false,
        saidCorrectNumber: false,
        nameMatchesId: false,
        addressProofClear: false,
      };
      return { ...prev, [kycId]: { ...curr, [key]: !curr[key] } };
    });
  };

  const handleSaveLimits = async (e: FormEvent) => {
    e.preventDefault();
    await adminUpdateRateLimits(Number(minRate), Number(maxRate));
  };

  const handleConfirmUpiSave = async () => {
    const ok = await adminUpdatePaymentUpiId(newUpiId, newPayeeName);
    if (ok) setConfirmingUpi(false);
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      pushToast(`${label} copied!`, 'success');
    } catch {
      pushToast('Unable to copy automatically.', 'warning');
    }
  };

  const handleEnableEmergencyAlerts = async () => {
    const res = await unlockAdminEmergencyAlerts();
    setAlertsUnlocked(true);
    if (res.notificationPermission === 'granted') {
      pushToast('Emergency alerts enabled (siren + desktop notifications).', 'success');
    } else {
      pushToast('Emergency siren audio unlocked for SOS alerts.', 'success');
    }
  };

  const handleAdminUpiDecision = async (
    partnerUid: string,
    decision: 'approved' | 'rejected'
  ) => {
    const reason = (upiRejectReasons[partnerUid] || '').trim();
    if (decision === 'rejected' && !reason) {
      pushToast('Please enter a clear reason before rejecting the payout UPI.', 'warning');
      return;
    }
    await adminReviewPartnerUpi(partnerUid, decision === 'approved', reason || undefined);
  };

  const selectedKyc = selectedKycId
    ? partnerKycList.find((k) => k.id === selectedKycId) || null
    : null;

  // Sweep expired (>30 days post-review) Firestore verification videos when Admin visits Verification
  useEffect(() => {
    if (!isAdmin || page !== 'verification' || cleanedExpiredRef.current || partnerKycList.length === 0) {
      return;
    }
    const reviewedUids = partnerKycList
      .filter((k) => k.status === 'approved' || k.status === 'rejected')
      .map((k) => k.userId);
    if (reviewedUids.length === 0) return;
    cleanedExpiredRef.current = true;
    void cleanupExpiredVerificationVideosForUsers(reviewedUids);
  }, [isAdmin, page, partnerKycList]);

  // Resolve Admin KYC selfie video from Firebase Storage OR Firestore base64/chunked fallback
  useEffect(() => {
    let cancelled = false;
    if (kycVideoObjectUrlRef.current) {
      URL.revokeObjectURL(kycVideoObjectUrlRef.current);
      kycVideoObjectUrlRef.current = null;
    }
    setResolvedKycVideo(null);
    setKycVideoError(false);

    if (!selectedKyc) {
      setKycVideoLoading(false);
      return;
    }

    setKycVideoLoading(true);
    resolveAdminVerificationVideo({
      uid: selectedKyc.userId,
      selfieVideoUrl: selectedKyc.selfieVideoUrl,
    })
      .then((res) => {
        if (cancelled) {
          if (res?.isObjectUrl) URL.revokeObjectURL(res.playUrl);
          return;
        }
        if (res?.isObjectUrl) {
          kycVideoObjectUrlRef.current = res.playUrl;
        }
        setResolvedKycVideo(res);
      })
      .catch(() => {
        if (!cancelled) setKycVideoError(true);
      })
      .finally(() => {
        if (!cancelled) setKycVideoLoading(false);
      });

    return () => {
      cancelled = true;
      if (kycVideoObjectUrlRef.current) {
        URL.revokeObjectURL(kycVideoObjectUrlRef.current);
        kycVideoObjectUrlRef.current = null;
      }
    };
  }, [selectedKyc?.id, selectedKyc?.userId, selectedKyc?.selfieVideoUrl]);

  // Resolve Admin KYC ID proof & Address proof images from Firebase Storage OR Firestore base64
  useEffect(() => {
    let cancelled = false;
    if (idProofObjectUrlRef.current) {
      URL.revokeObjectURL(idProofObjectUrlRef.current);
      idProofObjectUrlRef.current = null;
    }
    if (addrProofObjectUrlRef.current) {
      URL.revokeObjectURL(addrProofObjectUrlRef.current);
      addrProofObjectUrlRef.current = null;
    }
    setResolvedIdProof(null);
    setResolvedAddrProof(null);
    setIdProofError(false);
    setAddrProofError(false);

    if (!selectedKyc) {
      setIdProofLoading(false);
      setAddrProofLoading(false);
      return;
    }

    setIdProofLoading(true);
    resolveAdminVerificationFile({
      uid: selectedKyc.userId,
      fileType: 'idProof',
      fileUrl: selectedKyc.idProofUrl,
    })
      .then((res) => {
        if (cancelled) {
          if (res?.isObjectUrl) URL.revokeObjectURL(res.playUrl);
          return;
        }
        if (res?.isObjectUrl) idProofObjectUrlRef.current = res.playUrl;
        setResolvedIdProof(res);
      })
      .catch(() => {
        if (!cancelled) setIdProofError(true);
      })
      .finally(() => {
        if (!cancelled) setIdProofLoading(false);
      });

    setAddrProofLoading(true);
    resolveAdminVerificationFile({
      uid: selectedKyc.userId,
      fileType: 'addressProof',
      fileUrl: selectedKyc.addressProofUrl,
    })
      .then((res) => {
        if (cancelled) {
          if (res?.isObjectUrl) URL.revokeObjectURL(res.playUrl);
          return;
        }
        if (res?.isObjectUrl) addrProofObjectUrlRef.current = res.playUrl;
        setResolvedAddrProof(res);
      })
      .catch(() => {
        if (!cancelled) setAddrProofError(true);
      })
      .finally(() => {
        if (!cancelled) setAddrProofLoading(false);
      });

    return () => {
      cancelled = true;
      if (idProofObjectUrlRef.current) {
        URL.revokeObjectURL(idProofObjectUrlRef.current);
        idProofObjectUrlRef.current = null;
      }
      if (addrProofObjectUrlRef.current) {
        URL.revokeObjectURL(addrProofObjectUrlRef.current);
        addrProofObjectUrlRef.current = null;
      }
    };
  }, [selectedKyc?.id, selectedKyc?.userId, selectedKyc?.idProofUrl, selectedKyc?.addressProofUrl]);

  const q = searchQuery.trim().toLowerCase();

  const catalogTiles: {
    id: AdminPageId;
    title: string;
    description: string;
    badge?: string;
    alert?: boolean;
    gradient: string;
    icon: typeof IdentificationCard;
  }[] = [
    {
      id: 'verification',
      title: 'Partner Verification',
      description: 'Review live videos, 6-digit codes & IDs',
      badge: `${pendingKyc.length} pending`,
      alert: pendingKyc.length > 0,
      gradient: 'from-[#7C5CFF] to-[#9B6BFF]',
      icon: IdentificationCard,
    },
    {
      id: 'payments',
      title: 'Payment Verification',
      description: 'Verify customer 12-digit UTR & proofs',
      badge: `${pendingPayments.length} pending`,
      alert: pendingPayments.length > 0,
      gradient: 'from-[#06B6D4] to-[#3B82F6]',
      icon: CreditCard,
    },
    {
      id: 'payouts',
      title: 'Partner Payouts',
      description: 'Pay partner UPI with QR & UTR receipt',
      badge: `${requestedPayouts.length} queued`,
      alert: requestedPayouts.length > 0,
      gradient: 'from-[#10B981] to-[#059669]',
      icon: QrCode,
    },
    {
      id: 'bookings',
      title: 'Bookings & Listings',
      description: 'Track all bookings & companion cards',
      badge: `${bookings.length} total`,
      gradient: 'from-[#F59E0B] to-[#EC4899]',
      icon: CalendarCheck,
    },
    {
      id: 'users',
      title: 'Users & Access',
      description: 'Search members & manage account blocks',
      badge: `${adminUsers.length} users`,
      gradient: 'from-[#6366F1] to-[#8B5CF6]',
      icon: Users,
    },
    {
      id: 'sos_reports',
      title: 'SOS & Reports',
      description: 'Live emergency GPS alerts & conduct logs',
      badge: `${activeSos.length + openReports.length} open`,
      alert: activeSos.length + openReports.length > 0,
      gradient: 'from-[#EF4444] to-[#EC4899]',
      icon: ShieldWarning,
    },
    {
      id: 'active_meets',
      title: 'Active Meets',
      description: 'Live meetup GPS map & arrival tracking',
      badge: `${activeConfirmedMeets.length} live`,
      alert: adminLiveLocations.length > 0,
      gradient: 'from-[#14B8A6] to-[#0EA5E9]',
      icon: NavigationArrow,
    },
    {
      id: 'refunds',
      title: 'Refunds & Disputes',
      description: 'Approve refunds, log UTR & reverse wallet credit',
      badge: `${refunds.filter((r) => r.status === 'requested').length} open`,
      alert: refunds.some((r) => r.status === 'requested'),
      gradient: 'from-[#F97316] to-[#EF4444]',
      icon: ArrowCounterClockwise,
    },
    {
      id: 'error_logs',
      title: 'Error Logs',
      description: 'Scrubbed client runtime & boundary logs',
      badge: `${errorLogs.length} logs`,
      alert: errorLogs.length > 0,
      gradient: 'from-[#E11D48] to-[#9333EA]',
      icon: Bug,
    },
    {
      id: 'self_check',
      title: 'Self-check',
      description: 'Verify rules, UPI ID, App Check & rate limits',
      badge: 'Test',
      gradient: 'from-[#22D3EE] to-[#10B981]',
      icon: Heartbeat,
    },
    {
      id: 'settings',
      title: 'Platform Settings',
      description: 'Payment UPI ID audit log & hourly caps',
      badge: 'Config',
      gradient: 'from-[#475569] to-[#1E293B]',
      icon: Gear,
    },
  ];

  const healthStats = getTodayHealthStats();
  const pendingOver24h = pendingPayments.filter((b) => {
    const submitted = Date.parse(b.submittedAt);
    return Number.isFinite(submitted) && Date.now() - submitted > 24 * 60 * 60 * 1000;
  }).length;

  const runSelfCheck = async () => {
    setRunningSelfCheck(true);
    const results: SelfCheckResult[] = [];
    try {
      // 1. Rules deployed check (read forbidden security_probe doc)
      try {
        await getDoc(doc(db, 'security_probe', 'check'));
        results.push({
          id: 'rules_probe',
          label: 'Firestore rules deny forbidden reads',
          status: 'fail',
          detail: 'Unexpectedly succeeded reading security_probe/check. Redeploy firestore.rules.',
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
          results.push({
            id: 'rules_probe',
            label: 'Firestore rules deny forbidden reads',
            status: 'pass',
            detail: 'Probe read was blocked by Firestore security rules.',
          });
        } else {
          results.push({
            id: 'rules_probe',
            label: 'Firestore rules deny forbidden reads',
            status: 'warn',
            detail: `Probe failed with unexpected error: ${msg.slice(0, 120)}`,
          });
        }
      }

      // 2. UPI ID is not demo placeholder
      const activeUpi = (paymentConfig.upiId || APP_CONFIG.upi.id || '').trim().toLowerCase();
      const isDemoUpi = !activeUpi || activeUpi === 'velopal.demo@upi' || activeUpi.includes('example');
      results.push({
        id: 'upi_check',
        label: 'Live UPI ID configured (non-demo)',
        status: isDemoUpi ? 'fail' : 'pass',
        detail: isDemoUpi
          ? `Currently using placeholder UPI (${activeUpi || 'empty'}). Update in Platform Settings.`
          : `Configured UPI looks valid (${activeUpi}).`,
      });

      // 3. App Check status
      results.push({
        id: 'app_check',
        label: 'Firebase App Check (reCAPTCHA v3)',
        status: appCheckStatus.enabled ? 'pass' : 'warn',
        detail: appCheckStatus.detail,
      });

      // 4. Storage fallback check
      results.push({
        id: 'storage_fallback',
        label: 'Spark-plan Firestore upload fallback ready',
        status: typeof window !== 'undefined' && typeof HTMLCanvasElement !== 'undefined' ? 'pass' : 'warn',
        detail: 'Canvas compression and chunked Firestore video fallback are active.',
      });

      // 5. Partner hourly rates within configured min/max
      const minRate = platformSettings.minHourlyRate;
      const maxRate = platformSettings.maxHourlyRate;
      const outOfRange = companions.filter(
        (c) => typeof c.hourlyRate !== 'number' || c.hourlyRate < minRate || c.hourlyRate > maxRate
      );
      results.push({
        id: 'rate_bounds',
        label: `Partner rates within ${formatCurrencyINR(minRate)}–${formatCurrencyINR(maxRate)}`,
        status: outOfRange.length === 0 ? 'pass' : 'fail',
        detail:
          outOfRange.length === 0
            ? `All ${companions.length} listings are within bounds.`
            : `${outOfRange.length} listing(s) out of range: ${outOfRange.slice(0, 3).map((c) => c.name).join(', ')}`,
      });

      setSelfCheckResults(results);
    } finally {
      setRunningSelfCheck(false);
    }
  };

  return (
    <div className="space-y-4 w-full animate-spring-in pb-24">
      {/* Persistent Top Header */}
      <div className="glass-panel rounded-[24px] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={handleBackStep}
            aria-label={page === 'catalog' ? 'Back to Profile' : 'Back'}
            className="w-10 h-10 rounded-[14px] glass-subtle flex items-center justify-center text-slate-800 dark:text-slate-100 cursor-pointer shrink-0"
          >
            <ArrowLeft size={18} weight="bold" />
          </button>
          <VeloPalLogo size="sm" showWordmark={false} />
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-[#7C5CFF] dark:text-[#b4a4ff] truncate">
              {selectedKyc
                ? `Admin Panel / Partner Verification / ${selectedKyc.userName}`
                : page === 'catalog'
                  ? 'Platform Operations'
                  : `Admin Panel / ${ADMIN_PAGE_TITLES[page]}`}
            </div>
            <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate">
              {selectedKyc ? selectedKyc.userName : ADMIN_PAGE_TITLES[page]}
            </h1>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!alertsUnlocked ? (
            <button
              type="button"
              onClick={handleEnableEmergencyAlerts}
              className="glass-btn min-h-[38px] px-3.5 rounded-[12px] bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-md"
            >
              <Bell size={14} weight="fill" />
              Enable emergency alerts
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[12px] bg-emerald-500/12 border border-emerald-500/30 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <Bell size={13} weight="fill" />
              SOS Alerts Ready
            </span>
          )}
          {page !== 'catalog' && (
            <button
              type="button"
              onClick={() => navigateTo('catalog')}
              className="glass-btn min-h-[38px] px-3.5 rounded-[12px] glass-subtle text-xs font-bold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              All Categories
            </button>
          )}
        </div>
      </div>

      {/* Persistent 4 KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiCard label="Total Bookings" value={String(bookings.length)} />
        <KpiCard label="Booking Volume" value={formatCurrencyINR(totalGmv)} />
        <KpiCard
          label="Commission (15%)"
          value={formatCurrencyINR(totalCommission)}
          tone="text-emerald-600 dark:text-emerald-300"
        />
        <KpiCard
          label="Pending Queue"
          value={String(pendingKyc.length + pendingPayments.length + activeSos.length)}
          tone="text-amber-600 dark:text-amber-300"
        />
      </div>

      {/* PAGE: CATALOG HOME */}
      {page === 'catalog' && (
        <div className="space-y-4">
          {/* Admin System Health Card */}
          <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-3 border border-cyan-400/25">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-extrabold text-slate-900 dark:text-white">
                <Heartbeat size={18} weight="duotone" className="text-cyan-400" />
                System Health (Today)
              </div>
              <span className="text-[11px] font-mono font-bold text-slate-500 dark:text-slate-400">
                {APP_CONFIG.version}
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="rounded-2xl glass-subtle p-3">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Active SOS</div>
                <div className={`text-xl font-extrabold tabular-nums mt-0.5 ${activeSos.length > 0 ? 'text-rose-500' : 'text-emerald-500'}`}>
                  {activeSos.length}
                </div>
              </div>
              <div className="rounded-2xl glass-subtle p-3">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Pending payments &gt;24h</div>
                <div className={`text-xl font-extrabold tabular-nums mt-0.5 ${pendingOver24h > 0 ? 'text-amber-500' : 'text-emerald-500'}`}>
                  {pendingOver24h}
                </div>
              </div>
              <div className="rounded-2xl glass-subtle p-3">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Failed uploads today</div>
                <div className={`text-xl font-extrabold tabular-nums mt-0.5 ${healthStats.failedUploads > 0 ? 'text-amber-500' : 'text-slate-900 dark:text-white'}`}>
                  {healthStats.failedUploads}
                </div>
              </div>
              <div className="rounded-2xl glass-subtle p-3">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">Est. Firestore R / W</div>
                <div className="text-lg font-extrabold tabular-nums mt-0.5 text-slate-900 dark:text-white">
                  {healthStats.reads} / {healthStats.writes}
                </div>
              </div>
            </div>
          </div>

          <ConfettiBurst active={paymentApprovedBurst} />
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {catalogTiles.map((tile, idx) => {
            const Icon = tile.icon;
            return (
              <motion.button
                key={tile.id}
                type="button"
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: idx * 0.03, ...SPRING_BOUNCE }}
                whileTap={{ scale: 0.96 }}
                onClick={() => navigateTo(tile.id)}
                className="relative overflow-hidden rounded-[26px] p-4 min-h-[154px] text-left flex flex-col justify-between gap-3 hover:-translate-y-0.5 transition-all cursor-pointer border border-white/40 dark:border-white/22 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.45),inset_0_1px_0_rgba(255,255,255,0.58)] backdrop-blur-[14px]"
                style={{
                  background: tile.alert
                    ? 'linear-gradient(145deg, rgba(244,63,94,0.28) 0%, rgba(255,255,255,0.08) 100%)'
                    : 'linear-gradient(145deg, rgba(96,165,250,0.18) 0%, rgba(255,255,255,0.07) 100%)',
                }}
              >
                <div className="flex items-start justify-between gap-2 w-full">
                  <div
                    className={`w-11 h-11 rounded-[15px] bg-gradient-to-br ${tile.gradient} text-white flex items-center justify-center shadow-lg border border-white/55 shrink-0`}
                  >
                    <Icon size={22} weight="duotone" />
                  </div>
                  {tile.badge && (
                    <span
                      className={`text-[10px] font-extrabold px-2.5 py-0.5 rounded-full whitespace-nowrap tabular-nums ${
                        tile.alert
                          ? 'bg-rose-500 text-white shadow-md shadow-rose-500/45 border border-rose-200/70'
                          : 'bg-white/22 border border-white/40 text-slate-900 dark:text-white'
                      }`}
                    >
                      {tile.badge}
                    </span>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="text-sm font-extrabold text-slate-950 dark:text-white leading-tight">
                    {tile.title}
                  </div>
                  <p className="text-[11px] text-slate-700 dark:text-white/72 leading-snug line-clamp-2">
                    {tile.description}
                  </p>
                </div>
              </motion.button>
            );
          })}
          </div>
        </div>
      )}

      {/* SUB-PAGE: PARTNER VERIFICATION LIST OR DETAIL PAGE */}
      {page === 'verification' && selectedKyc && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-6 space-y-5">
          {(() => {
            const kyc = selectedKyc;
            const liveDoc = allLivenessCodes[kyc.userId];
            const displayCode = kyc.livenessCode || liveDoc?.code || '';
            const codeCreated = kyc.livenessCodeCreatedAt || liveDoc?.createdAt;
            const codeExpires = kyc.livenessCodeExpiresAt || liveDoc?.expiresAt;
            const videoUploadedAt = kyc.selfieVideoUploadedAt || kyc.updatedAt;
            const expiredAfterIssue = wasVideoUploadedAfterExpiry(codeExpires, videoUploadedAt);
            const checklist = checklists[kyc.id] ?? {
              faceMatchesId: false,
              saidCorrectNumber: false,
              nameMatchesId: false,
              addressProofClear: false,
            };
            const canApprove = isLivenessChecklistComplete(checklist);

            return (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <span>{kyc.userName}</span>
                      <GreenVerifiedTick verified={kyc.status === 'approved'} size="md" />
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                      {kyc.city} ({kyc.district}) · Pincode {kyc.pincode} · {kyc.docType.toUpperCase()}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      Terms {kyc.termsVersion} accepted {new Date(kyc.termsAcceptedAt).toLocaleString()}
                    </div>
                  </div>
                  <span
                    className={`px-3 py-1 rounded-full text-xs font-bold capitalize ${
                      kyc.status === 'approved'
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : kyc.status === 'rejected'
                          ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {kyc.status}
                  </span>
                </div>

                {/* Liveness Code Card */}
                <div className="rounded-[20px] glass-subtle p-4 flex flex-wrap items-center justify-between gap-3 border border-[#7C5CFF]/25">
                  <div className="space-y-1">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Assigned 6-Digit Liveness Code
                    </div>
                    <div className="font-mono text-2xl font-extrabold tracking-[0.2em] text-[#6344f5] dark:text-[#b4a4ff] flex flex-wrap items-center gap-2">
                      <span>{displayCode ? formatLivenessCode(displayCode) : 'No code attached'}</span>
                      {displayCode && (
                        <LiquidCopy
                          value={displayCode}
                          displayValue="Copy"
                          size="sm"
                          ariaLabel="Copy liveness code"
                        />
                      )}
                    </div>
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5 text-right">
                    {codeCreated && <div>Code created: {new Date(codeCreated).toLocaleString()}</div>}
                    {codeExpires && <div>Code expires: {new Date(codeExpires).toLocaleString()}</div>}
                    {videoUploadedAt && <div>Video uploaded: {new Date(videoUploadedAt).toLocaleString()}</div>}
                  </div>
                </div>

                {expiredAfterIssue && (
                  <div className="rounded-[14px] bg-rose-500/12 border border-rose-500/30 p-3 text-xs font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-2">
                    <Warning size={16} weight="fill" />
                    Selfie video was uploaded after the 10-minute liveness code expiry window.
                  </div>
                )}

                {/* Media Review Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  <div className="rounded-[18px] glass-subtle p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
                        <VideoCamera size={15} weight="duotone" className="text-[#7C5CFF]" />
                        Live Selfie Video
                      </div>
                      {resolvedKycVideo && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full glass-subtle text-slate-600 dark:text-slate-300">
                          {resolvedKycVideo.source === 'firestore' ? 'Private Backup' : 'Storage'}
                        </span>
                      )}
                    </div>
                    {kycVideoLoading ? (
                      <div className="w-full rounded-xl bg-slate-900/10 dark:bg-white/5 aspect-[4/3] flex items-center justify-center text-xs text-slate-500">
                        Loading verification video...
                      </div>
                    ) : resolvedKycVideo ? (
                      <video
                        key={resolvedKycVideo.playUrl}
                        src={resolvedKycVideo.playUrl}
                        controls
                        playsInline
                        onError={() => {
                          if (resolvedKycVideo.source === 'storage') {
                            void resolveAdminVerificationVideo({
                              uid: kyc.userId,
                              selfieVideoUrl: kyc.selfieVideoUrl,
                              preferFirestoreFallback: true,
                            }).then((fallback) => {
                              if (fallback) {
                                if (kycVideoObjectUrlRef.current) {
                                  URL.revokeObjectURL(kycVideoObjectUrlRef.current);
                                }
                                if (fallback.isObjectUrl) {
                                  kycVideoObjectUrlRef.current = fallback.playUrl;
                                }
                                setResolvedKycVideo(fallback);
                              } else {
                                setKycVideoError(true);
                              }
                            });
                          } else {
                            setKycVideoError(true);
                          }
                        }}
                        className="w-full rounded-xl bg-black aspect-[4/3] object-cover"
                      />
                    ) : kycVideoError ? (
                      <p className="text-xs text-rose-500">Could not load verification video.</p>
                    ) : (
                      <p className="text-xs text-slate-500">No video uploaded.</p>
                    )}
                  </div>

                  <div className="rounded-[18px] glass-subtle p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Masked Government ID
                      </div>
                      {resolvedIdProof && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full glass-subtle text-slate-600 dark:text-slate-300">
                          {resolvedIdProof.source === 'firestore' ? 'Private Backup' : 'Storage'}
                        </span>
                      )}
                    </div>
                    {idProofLoading ? (
                      <div className="w-full rounded-xl bg-slate-900/10 dark:bg-white/5 aspect-[4/3] flex items-center justify-center text-xs text-slate-500">
                        Loading ID photo...
                      </div>
                    ) : resolvedIdProof ? (
                      <a href={resolvedIdProof.playUrl} target="_blank" rel="noreferrer" className="block">
                        <img
                          src={resolvedIdProof.playUrl}
                          alt="ID proof"
                          onError={() => {
                            if (resolvedIdProof.source === 'storage') {
                              void resolveAdminVerificationFile({
                                uid: kyc.userId,
                                fileType: 'idProof',
                                fileUrl: kyc.idProofUrl,
                                preferFirestoreFallback: true,
                              }).then((fallback) => {
                                if (fallback) {
                                  if (idProofObjectUrlRef.current) {
                                    URL.revokeObjectURL(idProofObjectUrlRef.current);
                                  }
                                  if (fallback.isObjectUrl) {
                                    idProofObjectUrlRef.current = fallback.playUrl;
                                  }
                                  setResolvedIdProof(fallback);
                                } else {
                                  setIdProofError(true);
                                }
                              });
                            } else {
                              setIdProofError(true);
                            }
                          }}
                          className="w-full rounded-xl aspect-[4/3] object-cover border border-white/25"
                        />
                      </a>
                    ) : idProofError ? (
                      <p className="text-xs text-rose-500">Could not load ID photo.</p>
                    ) : (
                      <p className="text-xs text-slate-500">No ID photo.</p>
                    )}
                  </div>

                  <div className="rounded-[18px] glass-subtle p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-bold text-slate-800 dark:text-slate-100">
                        Address Proof
                      </div>
                      {resolvedAddrProof && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full glass-subtle text-slate-600 dark:text-slate-300">
                          {resolvedAddrProof.source === 'firestore' ? 'Private Backup' : 'Storage'}
                        </span>
                      )}
                    </div>
                    {addrProofLoading ? (
                      <div className="w-full rounded-xl bg-slate-900/10 dark:bg-white/5 aspect-[4/3] flex items-center justify-center text-xs text-slate-500">
                        Loading address proof...
                      </div>
                    ) : resolvedAddrProof ? (
                      <a href={resolvedAddrProof.playUrl} target="_blank" rel="noreferrer" className="block">
                        <img
                          src={resolvedAddrProof.playUrl}
                          alt="Address proof"
                          onError={() => {
                            if (resolvedAddrProof.source === 'storage') {
                              void resolveAdminVerificationFile({
                                uid: kyc.userId,
                                fileType: 'addressProof',
                                fileUrl: kyc.addressProofUrl,
                                preferFirestoreFallback: true,
                              }).then((fallback) => {
                                if (fallback) {
                                  if (addrProofObjectUrlRef.current) {
                                    URL.revokeObjectURL(addrProofObjectUrlRef.current);
                                  }
                                  if (fallback.isObjectUrl) {
                                    addrProofObjectUrlRef.current = fallback.playUrl;
                                  }
                                  setResolvedAddrProof(fallback);
                                } else {
                                  setAddrProofError(true);
                                }
                              });
                            } else {
                              setAddrProofError(true);
                            }
                          }}
                          className="w-full rounded-xl aspect-[4/3] object-cover border border-white/25"
                        />
                      </a>
                    ) : addrProofError ? (
                      <p className="text-xs text-rose-500">Could not load address proof.</p>
                    ) : (
                      <p className="text-xs text-slate-500">No address proof.</p>
                    )}
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug">
                      {kyc.fullAddress}
                    </p>
                  </div>
                </div>

                {/* 4-Item Verification Checklist */}
                <div className="rounded-[20px] glass-subtle p-4 space-y-2.5">
                  <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                    Liveness &amp; Document Checklist (required to approve)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {LIVENESS_CHECKLIST_ITEMS.map((item) => {
                      const checked = Boolean(checklist[item.key]);
                      return (
                        <label
                          key={item.key}
                          className={`rounded-xl px-3 py-2.5 text-xs flex items-center gap-2.5 cursor-pointer border transition-colors ${
                            checked
                              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-900 dark:text-emerald-200 font-semibold'
                              : 'glass-panel border-transparent text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCheck(kyc.id, item.key)}
                            className="accent-emerald-600 w-4 h-4 shrink-0"
                          />
                          <span>{item.label}</span>
                        </label>
                      );
                    })}
                  </div>
                </div>

                {/* Partner Payout UPI Name-Match Verification */}
                {(() => {
                  const kycUser = adminUsers.find((u) => u.uid === kyc.userId);
                  const verifiedIdName = kyc.verifiedName || kycUser?.verifiedName || kyc.userName;
                  const payoutDoc = allPartnerPayouts[kyc.userId] || null;
                  return (
                    <PartnerUpiReviewCard
                      verifiedName={verifiedIdName}
                      payoutUpi={payoutDoc}
                      rejectReason={upiRejectReasons[kyc.userId] || ''}
                      onRejectReasonChange={(val) =>
                        setUpiRejectReasons((prev) => ({ ...prev, [kyc.userId]: val }))
                      }
                      onCopy={copyText}
                      onApprove={() => handleAdminUpiDecision(kyc.userId, 'approved')}
                      onReject={() => handleAdminUpiDecision(kyc.userId, 'rejected')}
                    />
                  );
                })()}

                {/* Actions */}
                <div className="space-y-3 pt-2 border-t border-slate-900/10 dark:border-white/10">
                  <input
                    type="text"
                    value={rejectReasons[kyc.id] || ''}
                    onChange={(e) =>
                      setRejectReasons((prev) => ({ ...prev, [kyc.id]: e.target.value }))
                    }
                    placeholder="Rejection or revocation reason (shown to applicant)..."
                    className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
                  />
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="button"
                      disabled={!canApprove}
                      onClick={() => adminReviewPartnerKyc(kyc.id, 'approved')}
                      className="min-h-[44px] px-5 rounded-[14px] bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                    >
                      <Check size={16} weight="bold" />
                      Approve Partner
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        adminReviewPartnerKyc(
                          kyc.id,
                          'rejected',
                          rejectReasons[kyc.id] ||
                            'Liveness code or document proof did not match clearly. Please resubmit.'
                        )
                      }
                      className="min-h-[44px] px-5 rounded-[14px] bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <X size={16} weight="bold" />
                      Reject
                    </button>
                    {kyc.status === 'approved' && (
                      <div className="min-w-[200px]">
                        <HoldToConfirm
                          size="sm"
                          durationMs={1400}
                          label="Hold to Revoke Approval"
                          holdingLabel="Keep holding…"
                          successLabel="Approval revoked"
                          keyboardAltLabel="Revoke partner approval"
                          onConfirm={() =>
                            adminReviewPartnerKyc(
                              kyc.id,
                              'rejected',
                              rejectReasons[kyc.id] ||
                                'Verification revoked during routine safety review.'
                            )
                          }
                        />
                      </div>
                    )}
                  </div>
                </div>
              </>
            );
          })()}
        </div>
      )}

      {page === 'verification' && !selectedKyc && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <FilterToolbar
            search={searchQuery}
            onSearch={setSearchQuery}
            placeholder="Search partner name, city, or liveness code..."
            filter={statusFilter}
            onFilter={setStatusFilter}
            options={[
              ['all', 'All'],
              ['pending', `Pending (${pendingKyc.length})`],
              ['approved', 'Approved'],
              ['rejected', 'Rejected'],
            ]}
          />

          {(() => {
            const list = partnerKycList.filter((k) => {
              if (statusFilter !== 'all' && k.status !== statusFilter) return false;
              if (!q) return true;
              return (
                k.userName.toLowerCase().includes(q) ||
                k.city.toLowerCase().includes(q) ||
                (k.livenessCode || '').includes(q)
              );
            });
            if (list.length === 0) return <EmptyState text="Nothing pending" />;
            return (
              <div className="divide-y divide-slate-900/8 dark:divide-white/8">
                {list.map((k) => (
                  <div
                    key={k.id}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        <span className="truncate">{k.userName}</span>
                        <GreenVerifiedTick verified={k.status === 'approved'} size="sm" />
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {k.city} ({k.district}) · {k.docType.toUpperCase()} ·{' '}
                        <span className="capitalize font-semibold">{k.status}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo('verification', k.id)}
                      className="min-h-[38px] px-4 rounded-xl bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] text-white text-xs font-bold cursor-pointer shrink-0"
                    >
                      Review KYC
                    </button>
                  </div>
                ))}
              </div>
            );
          })()}
        </div>
      )}

      {/* SUB-PAGE: PAYMENTS (REAL-TIME payments/ COLLECTION) */}
      {page === 'payments' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <FilterToolbar
            search={searchQuery}
            onSearch={setSearchQuery}
            placeholder="Search customer, phone, partner, or 12-digit UTR..."
            filter={statusFilter}
            onFilter={setStatusFilter}
            options={[
              ['pending_verification', `Pending (${pendingPayments.length})`],
              ['approved', `Approved (${approvedPayments.length})`],
              ['rejected', `Rejected (${rejectedPayments.length})`],
            ]}
          />

          {(() => {
            const activeStatus =
              statusFilter === 'approved' || statusFilter === 'rejected'
                ? statusFilter
                : 'pending_verification';
            const list = mergedPayments.filter((p) => {
              if (p.status !== activeStatus) return false;
              if (!q) return true;
              return (
                p.customerName.toLowerCase().includes(q) ||
                p.customerPhone.toLowerCase().includes(q) ||
                p.partnerName.toLowerCase().includes(q) ||
                p.utr.toLowerCase().includes(q) ||
                p.bookingId.toLowerCase().includes(q)
              );
            });
            if (list.length === 0) {
              return (
                <EmptyState
                  text={
                    activeStatus === 'pending_verification'
                      ? 'No pending payments to verify'
                      : activeStatus === 'approved'
                        ? 'No approved payments yet'
                        : 'No rejected payments yet'
                  }
                />
              );
            }
            return (
              <div className="space-y-3">
                {list.map((p) => {
                  const comp = companions.find((c) => c.id === p.partnerId);
                  const custUser = adminUsers.find((u) => u.uid === p.customerId);
                  const phone = p.customerPhone || custUser?.phone || '';
                  const rejectDraft = paymentRejectReasons[p.bookingId] || '';
                  const statusTone =
                    p.status === 'approved'
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : p.status === 'rejected'
                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                        : 'bg-amber-500/20 text-amber-700 dark:text-amber-200';
                  const statusLabel =
                    p.status === 'approved'
                      ? 'Approved'
                      : p.status === 'rejected'
                        ? 'Rejected'
                        : 'Pending verification';
                  return (
                    <div
                      key={p.bookingId}
                      className="glass-subtle rounded-[22px] p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0 space-y-1">
                          <div className="text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                            <span>{p.customerName}</span>
                            {phone && (
                              <span className="text-xs font-mono font-semibold text-slate-600 dark:text-slate-300">
                                ({phone})
                              </span>
                            )}
                            <span className="text-slate-400">→</span>
                            <span>{p.partnerName}</span>
                            <GreenVerifiedTick
                              verified={comp?.approvalStatus === 'approved'}
                              size="sm"
                            />
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-300">
                            {p.bookingDate || 'Date N/A'}
                            {p.bookingTimeSlot ? ` · ${p.bookingTimeSlot}` : ''} · Ref{' '}
                            <span className="font-mono">{p.bookingId}</span> ·{' '}
                            {formatRelativeSecondsAgo(p.submittedAt)}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className="text-base font-extrabold tabular-nums text-emerald-600 dark:text-emerald-300">
                            {formatCurrencyINR(p.amount)}
                          </span>
                          <span
                            className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${statusTone}`}
                          >
                            {statusLabel}
                          </span>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                        <div className="rounded-xl bg-white/60 dark:bg-white/5 p-2.5">
                          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            Amount Split
                          </div>
                          <div className="font-semibold text-slate-900 dark:text-white tabular-nums mt-0.5">
                            Fee 15%: {formatCurrencyINR(p.platformFee)} · Partner 85%:{' '}
                            {formatCurrencyINR(p.partnerEarning)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-white/60 dark:bg-white/5 p-2.5 sm:col-span-2 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                              12-digit UTR
                            </div>
                            <div className="font-mono font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                              {p.utr || 'No UTR provided'}
                            </div>
                          </div>
                          {p.utr && (
                            <LiquidCopy
                              value={p.utr}
                              displayValue="Copy UTR"
                              size="sm"
                              ariaLabel="Copy UTR number"
                            />
                          )}
                        </div>
                      </div>

                      <PaymentScreenshotPreview
                        bookingId={p.bookingId}
                        screenshotRef={p.screenshotRef}
                        onZoom={(url) => setZoomedProofUrl(url)}
                      />

                      {p.status === 'rejected' && p.rejectionReason && (
                        <div className="text-xs text-rose-600 dark:text-rose-300 font-semibold">
                          Rejection reason: {p.rejectionReason}
                        </div>
                      )}

                      {p.status === 'pending_verification' && (
                        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1 border-t border-slate-900/8 dark:border-white/8">
                          <input
                            type="text"
                            value={rejectDraft}
                            onChange={(e) =>
                              setPaymentRejectReasons((prev) => ({
                                ...prev,
                                [p.bookingId]: e.target.value,
                              }))
                            }
                            placeholder="Optional rejection reason (e.g. UTR mismatch)..."
                            className="glass-input flex-1 h-9 px-3 rounded-xl text-xs"
                          />
                          <div className="flex gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={async () => {
                                await adminConfirmPayment(p.bookingId, true);
                                setPaymentApprovedBurst(true);
                                window.setTimeout(() => setPaymentApprovedBurst(false), 2600);
                              }}
                              className="min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                            >
                              Approve Payment
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                adminConfirmPayment(
                                  p.bookingId,
                                  false,
                                  rejectDraft.trim() || 'UTR mismatch or unclear proof'
                                )
                              }
                              className="min-h-[38px] px-4 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}

          {zoomedProofUrl && (
            <div
              role="dialog"
              aria-modal="true"
              className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4"
              onClick={() => setZoomedProofUrl(null)}
            >
              <div
                className="relative max-w-2xl w-full glass-panel-strong rounded-[26px] p-3"
                onClick={(e) => e.stopPropagation()}
              >
                <button
                  type="button"
                  onClick={() => setZoomedProofUrl(null)}
                  aria-label="Close preview"
                  className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-900/80 text-white flex items-center justify-center cursor-pointer z-10"
                >
                  <X size={18} />
                </button>
                <img
                  src={zoomedProofUrl}
                  alt="Customer payment screenshot"
                  className="w-full max-h-[80vh] object-contain rounded-[18px] bg-black/20"
                />
              </div>
            </div>
          )}
        </div>
      )}

      {/* SUB-PAGE: PARTNER PAYOUTS WITH QR CODE, COPY, DEEP LINK & UTR */}
      {page === 'payouts' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <FilterToolbar
            search={searchQuery}
            onSearch={setSearchQuery}
            placeholder="Search partner name, UPI ID, or UTR..."
            filter={statusFilter}
            onFilter={setStatusFilter}
            options={[
              ['all', 'All'],
              ['requested', `Queued (${requestedPayouts.length})`],
              ['paid', 'Paid'],
              ['rejected', 'Rejected'],
            ]}
          />

          {(() => {
            const list = payouts.filter((p) => {
              if (statusFilter !== 'all' && p.status !== statusFilter) return false;
              if (!q) return true;
              return (
                p.companionName.toLowerCase().includes(q) ||
                p.upiId.toLowerCase().includes(q) ||
                (p.utrNumber || '').toLowerCase().includes(q)
              );
            });
            if (list.length === 0) return <EmptyState text="Nothing pending" />;
            return (
              <div className="space-y-4">
                {list.map((p) => {
                  const upiUri = `upi://pay?pa=${encodeURIComponent(p.upiId)}&pn=${encodeURIComponent(
                    p.companionName
                  )}&am=${p.amount}&cu=INR&tn=${encodeURIComponent(`VeloPal payout ${p.id}`)}`;
                  const comp = companions.find((c) => c.ownerId === p.companionOwnerId);
                  const ownerUser = adminUsers.find((u) => u.uid === p.companionOwnerId);
                  const ownerKyc = partnerKycList.find((k) => k.userId === p.companionOwnerId);
                  const livePayoutDoc = allPartnerPayouts[p.companionOwnerId];
                  const effectivePayoutDoc: PartnerPayoutUpi = livePayoutDoc || {
                    upiId: p.upiId,
                    holderName: '',
                    updatedAt: p.createdAt,
                    history: [],
                  };
                  const verifiedName =
                    ownerUser?.verifiedName ||
                    ownerKyc?.verifiedName ||
                    comp?.verifiedName ||
                    p.companionName;
                  const checklistConfirmed = Boolean(payoutChecklistConfirmed[p.id]);

                  return (
                    <div
                      key={p.id}
                      className="rounded-[22px] glass-subtle p-4 space-y-4 border border-white/30 dark:border-white/10"
                    >
                      <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                        <div className="flex items-start gap-4 min-w-0">
                          {p.status === 'requested' && (
                            <div className="p-2 rounded-2xl bg-white shadow-sm shrink-0">
                              <QRCodeSVG value={upiUri} size={96} />
                            </div>
                          )}
                          <div className="min-w-0 space-y-1.5">
                            <div className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                              <span>{p.companionName}</span>
                              <GreenVerifiedTick
                                verified={comp?.approvalStatus === 'approved'}
                                size="sm"
                              />
                              <span className="text-emerald-600 dark:text-emerald-300 tabular-nums">
                                · {formatCurrencyINR(p.amount)}
                              </span>
                            </div>
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <LiquidCopy
                                value={p.upiId}
                                size="sm"
                                ariaLabel="Copy partner UPI ID"
                              />
                              {p.status === 'requested' && (
                                <a
                                  href={upiUri}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#7C5CFF] text-white text-[11px] font-bold"
                                >
                                  <CurrencyInr size={12} /> Pay via UPI app
                                </a>
                              )}
                            </div>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">
                              Requested {new Date(p.createdAt).toLocaleString()} · Status:{' '}
                              <span className="capitalize font-semibold">{p.status}</span>
                              {p.utrNumber ? ` · UTR: ${p.utrNumber}` : ''}
                            </div>
                          </div>
                        </div>

                        {p.status === 'requested' && (
                          <div className="flex flex-col gap-2 shrink-0 md:max-w-sm w-full md:w-auto">
                            <label className="rounded-xl px-3 py-2 text-[11px] flex items-start gap-2 cursor-pointer border border-amber-500/35 bg-amber-500/10 text-slate-800 dark:text-slate-100">
                              <input
                                type="checkbox"
                                checked={checklistConfirmed}
                                onChange={(e) =>
                                  setPayoutChecklistConfirmed((prev) => ({
                                    ...prev,
                                    [p.id]: e.target.checked,
                                  }))
                                }
                                className="accent-emerald-600 w-4 h-4 mt-0.5 shrink-0"
                              />
                              <span>
                                The name shown in my UPI app after entering this UPI ID matches the verified name
                              </span>
                            </label>
                            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                              <input
                                type="text"
                                value={payoutUtrs[p.id] || ''}
                                onChange={(e) =>
                                  setPayoutUtrs((prev) => ({ ...prev, [p.id]: e.target.value }))
                                }
                                placeholder="Bank / UPI UTR"
                                className="glass-input h-10 px-3 rounded-xl text-xs font-mono w-full sm:w-40"
                              />
                              <button
                                type="button"
                                disabled={!checklistConfirmed}
                                onClick={() => adminProcessPayout(p.id, 'paid', payoutUtrs[p.id])}
                                className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer whitespace-nowrap disabled:opacity-45 disabled:cursor-not-allowed"
                              >
                                Mark as paid
                              </button>
                              <button
                                type="button"
                                onClick={() => adminProcessPayout(p.id, 'rejected')}
                                className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          </div>
                        )}
                      </div>

                      <PartnerUpiReviewCard
                        verifiedName={verifiedName}
                        payoutUpi={effectivePayoutDoc}
                        rejectReason={upiRejectReasons[p.companionOwnerId] || ''}
                        onRejectReasonChange={(val) =>
                          setUpiRejectReasons((prev) => ({ ...prev, [p.companionOwnerId]: val }))
                        }
                        onCopy={copyText}
                        onApprove={() => handleAdminUpiDecision(p.companionOwnerId, 'approved')}
                        onReject={() => handleAdminUpiDecision(p.companionOwnerId, 'rejected')}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* SUB-PAGE: BOOKINGS & LISTINGS */}
      {page === 'bookings' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <FilterToolbar
            search={searchQuery}
            onSearch={setSearchQuery}
            placeholder="Search bookings or partner listings..."
            filter={statusFilter}
            onFilter={setStatusFilter}
            options={[
              ['all', `Bookings (${bookings.length})`],
              ['confirmed', 'Confirmed'],
              ['pending', 'Pending'],
              ['listings', `Companion Listings (${companions.length})`],
            ]}
          />

          {statusFilter === 'listings' ? (
            companions.length === 0 ? (
              <EmptyState text="Nothing pending" />
            ) : (
              <div className="divide-y divide-slate-900/8 dark:divide-white/8">
                {companions
                  .filter(
                    (c) =>
                      !q ||
                      c.name.toLowerCase().includes(q) ||
                      c.city.toLowerCase().includes(q)
                  )
                  .map((c) => (
                    <div
                      key={c.id}
                      className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <span>{c.name}</span>
                          <GreenVerifiedTick verified={c.approvalStatus === 'approved'} size="sm" />
                          <span className="text-xs font-semibold text-slate-500">
                            · {c.city}
                          </span>
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300">
                          {formatCurrencyINR(c.hourlyRate)}/hr · Status:{' '}
                          <span className="capitalize font-semibold">{c.approvalStatus}</span>
                        </div>
                      </div>
                      <div className="flex gap-2">
                        {c.approvalStatus !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => adminApproveCompanion(c.id, 'approved')}
                            className="px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        {c.approvalStatus !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => adminApproveCompanion(c.id, 'rejected')}
                            className="px-3.5 py-2 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
                          >
                            Suspend
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            )
          ) : (
            (() => {
              const list = bookings.filter((b) => {
                if (statusFilter !== 'all' && b.status !== statusFilter) return false;
                if (!q) return true;
                return (
                  b.customerName.toLowerCase().includes(q) ||
                  b.companionName.toLowerCase().includes(q) ||
                  b.companionCity.toLowerCase().includes(q)
                );
              });
              if (list.length === 0) return <EmptyState text="Nothing pending" />;
              return (
                <div className="divide-y divide-slate-900/8 dark:divide-white/8">
                  {list.map((b) => {
                    const comp = companions.find((c) => c.id === b.companionId);
                    return (
                      <div
                        key={b.id}
                        className="py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                            <span>{b.customerName}</span>
                            <span className="text-slate-400">with</span>
                            <span>{b.companionName}</span>
                            <GreenVerifiedTick
                              verified={comp?.approvalStatus === 'approved'}
                              size="sm"
                            />
                          </div>
                          <div className="text-slate-600 dark:text-slate-300">
                            {b.date} · {b.timeSlot} · {b.meetingPlace} ({b.companionCity})
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-extrabold tabular-nums text-slate-900 dark:text-white">
                            {formatCurrencyINR(b.totalAmount)}
                          </div>
                          <div className="capitalize text-slate-500">{b.status}</div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            })()
          )}
        </div>
      )}

      {/* SUB-PAGE: USERS & ACCESS */}
      {page === 'users' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <FilterToolbar
            search={searchQuery}
            onSearch={setSearchQuery}
            placeholder="Search name, email, or city..."
            filter={statusFilter}
            onFilter={setStatusFilter}
            options={[
              ['all', `All (${adminUsers.length})`],
              ['companion', 'Partners'],
              ['customer', 'Customers'],
              ['blocked', 'Blocked'],
            ]}
          />

          {(() => {
            const list = adminUsers.filter((u) => {
              const isBlocked = Boolean(u.isBlocked || u.blocked);
              if (statusFilter === 'blocked' && !isBlocked) return false;
              if (statusFilter === 'companion' && u.role !== 'companion') return false;
              if (statusFilter === 'customer' && u.role !== 'customer') return false;
              if (!q) return true;
              return (
                u.displayName.toLowerCase().includes(q) ||
                (u.email || '').toLowerCase().includes(q) ||
                u.city.toLowerCase().includes(q)
              );
            });
            if (list.length === 0) return <EmptyState text="Nothing pending" />;
            return (
              <div className="divide-y divide-slate-900/8 dark:divide-white/8">
                {list.map((u) => {
                  const isBlocked = Boolean(u.isBlocked || u.blocked);
                  const payoutDoc = allPartnerPayouts[u.uid];
                  const userKyc = partnerKycList.find((k) => k.userId === u.uid);
                  const verifiedIdName = u.verifiedName || userKyc?.verifiedName;
                  const upiCheck = payoutDoc
                    ? resolveUpiApprovalState(payoutDoc, verifiedIdName || u.displayName)
                    : null;
                  return (
                    <div
                      key={u.uid}
                      className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                          <span>{u.displayName}</span>
                          <GreenVerifiedTick verified={u.partnerStatus === 'approved'} size="sm" />
                          {isBlocked && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-600 dark:text-rose-300">
                              Blocked
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-300 truncate">
                          {u.email} · {u.role === 'companion' ? 'Partner' : 'Customer'} · {u.city}
                        </div>
                        {(verifiedIdName || payoutDoc) && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2 pt-0.5">
                            {verifiedIdName && (
                              <span>
                                Verified ID: <strong className="text-slate-900 dark:text-white">{verifiedIdName}</strong>
                              </span>
                            )}
                            {payoutDoc?.holderName && (
                              <span>
                                · UPI holder: <strong className="text-slate-900 dark:text-white">{payoutDoc.holderName}</strong>
                              </span>
                            )}
                            {upiCheck?.match && (
                              <NameMatchBadge status={upiCheck.match.status} score={upiCheck.match.score} />
                            )}
                          </div>
                        )}
                      </div>
                      {isBlocked ? (
                        <button
                          type="button"
                          onClick={() => adminSetUserBlocked(u.uid, false)}
                          className="min-h-[44px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <Prohibit size={14} />
                          Unblock
                        </button>
                      ) : (
                        <div className="w-[165px] shrink-0">
                          <HoldToConfirm
                            size="sm"
                            durationMs={1200}
                            icon={<Prohibit size={14} />}
                            label="Hold to Block"
                            holdingLabel="Holding…"
                            successLabel="Blocked"
                            keyboardAltLabel={`Block ${u.displayName}`}
                            onConfirm={() => adminSetUserBlocked(u.uid, true)}
                          />
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      )}

      {/* SUB-PAGE: SOS & SAFETY REPORTS */}
      {page === 'sos_reports' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-5">
          <FilterToolbar
            search={searchQuery}
            onSearch={setSearchQuery}
            placeholder="Search SOS alerts or safety reports..."
            filter={statusFilter}
            onFilter={setStatusFilter}
            options={[
              ['all', 'All'],
              ['sos', `SOS Alerts (${sosAlerts.length})`],
              ['reports', `Reports (${reports.length})`],
            ]}
          />

          {statusFilter !== 'reports' && (
            <div className="space-y-3">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <ShieldWarning size={18} weight="fill" className="text-rose-500" />
                Emergency SOS Alerts
              </h2>
              {(() => {
                const filteredSos = sosAlerts.filter(
                  (s) =>
                    !q ||
                    s.userName.toLowerCase().includes(q) ||
                    s.contactName.toLowerCase().includes(q)
                );
                if (filteredSos.length === 0) return <EmptyState text="Nothing pending" />;
                return filteredSos.map((s) => {
                  const sosUser = adminUsers.find((u) => u.uid === s.userId);
                  const sosKyc = partnerKycList.find((k) => k.userId === s.userId);
                  const sosPayout = allPartnerPayouts[s.userId];
                  const verifiedIdName = sosUser?.verifiedName || sosKyc?.verifiedName;
                  const sosUpiCheck = sosPayout
                    ? resolveUpiApprovalState(sosPayout, verifiedIdName || s.userName)
                    : null;
                  return (
                    <div
                      key={s.id}
                      className={`rounded-[18px] p-4 space-y-2 border ${
                        s.status === 'active'
                          ? 'bg-rose-500/12 border-rose-500/40'
                          : 'glass-subtle border-white/25'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <div className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                            <span>{s.userName}</span>
                            <GreenVerifiedTick verified={sosUser?.partnerStatus === 'approved'} size="sm" />
                            <span>({s.userRole}) · <span className="uppercase">{s.status}</span></span>
                            {s.rateLimitFlagged && (
                              <span className="px-2 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/50 text-[10px] font-extrabold text-amber-200">
                                Rate limit flagged
                              </span>
                            )}
                            {s.botFlagged && (
                              <span className="px-2 py-0.5 rounded-full bg-purple-500/20 border border-purple-400/50 text-[10px] font-extrabold text-purple-200">
                                Bot check flagged
                              </span>
                            )}
                          </div>
                          {s.flaggedReason && (
                            <div className="text-[11px] text-amber-300 font-semibold">
                              Flag note: {s.flaggedReason}
                            </div>
                          )}
                          <div className="text-xs text-slate-600 dark:text-slate-300">
                            Phone: {s.userPhone || '—'} · Emergency: {s.contactName} ({s.contactPhone})
                          </div>
                          {(verifiedIdName || sosPayout?.holderName) && (
                            <div className="text-[11px] text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-2 pt-0.5">
                              {verifiedIdName && (
                                <span>
                                  Verified ID: <strong className="text-slate-900 dark:text-white">{verifiedIdName}</strong>
                                </span>
                              )}
                              {sosPayout?.holderName && (
                                <span>
                                  · UPI holder: <strong className="text-slate-900 dark:text-white">{sosPayout.holderName}</strong>
                                </span>
                              )}
                              {sosUpiCheck?.match && (
                                <NameMatchBadge status={sosUpiCheck.match.status} score={sosUpiCheck.match.score} />
                              )}
                            </div>
                          )}
                          {s.resolutionNote && (
                            <div className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 pt-0.5">
                              Resolution note: {s.resolutionNote}
                            </div>
                          )}
                        </div>
                        <span className="text-[11px] text-slate-500">
                          {new Date(s.createdAt).toLocaleString()}
                        </span>
                      </div>
                    <div className="flex flex-wrap gap-2">
                      {s.mapsUrl && (
                        <a
                          href={s.mapsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold"
                        >
                          <MapPin size={14} /> Open GPS Map
                        </a>
                      )}
                      {s.status === 'active' && (
                        <button
                          type="button"
                          onClick={() => adminUpdateSosStatus(s.id, 'acknowledged')}
                          className="px-3.5 py-1.5 rounded-xl bg-amber-500 text-white text-xs font-bold cursor-pointer"
                        >
                          Acknowledge
                        </button>
                      )}
                      {s.status !== 'resolved' && (
                        <button
                          type="button"
                          onClick={() => adminUpdateSosStatus(s.id, 'resolved')}
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Resolve
                        </button>
                      )}
                    </div>
                  </div>
                  );
                });
              })()}
            </div>
          )}

          {statusFilter !== 'sos' && (
            <div className="space-y-3 pt-2 border-t border-slate-900/8 dark:border-white/8">
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                Safety Reports
              </h2>
              {(() => {
                const filteredRep = reports.filter(
                  (r) =>
                    !q ||
                    r.reportedName.toLowerCase().includes(q) ||
                    r.reason.toLowerCase().includes(q)
                );
                if (filteredRep.length === 0) return <EmptyState text="Nothing pending" />;
                return filteredRep.map((r) => (
                  <div
                    key={r.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 border-b last:border-b-0 border-slate-900/8 dark:border-white/8"
                  >
                    <div className="max-w-xl">
                      <div className="text-sm font-bold text-slate-900 dark:text-white">
                        {r.reportedName} — {r.reason}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                        {r.details} · Status: <span className="capitalize">{r.status}</span>
                      </div>
                    </div>
                    {r.status !== 'resolved' && (
                      <button
                        type="button"
                        onClick={() => adminResolveReport(r.id, 'resolved')}
                        className="px-4 py-2 rounded-xl bg-[#6344f5] text-white text-xs font-bold cursor-pointer"
                      >
                        Mark Resolved
                      </button>
                    )}
                  </div>
                ));
              })()}
            </div>
          )}
        </div>
      )}

      {/* SUB-PAGE: ACTIVE MEETS WITH LIVE LEAFLET MAP */}
      {page === 'active_meets' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <NavigationArrow size={18} weight="duotone" className="text-[#06B6D4]" />
                Live Meetup Map ({adminLiveLocations.length} sharing GPS)
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Shows planned public venues and live coordinates for confirmed bookings.
              </p>
            </div>
          </div>

          <ActiveMeetsMap
            bookings={activeConfirmedMeets}
            liveLocations={adminLiveLocations}
          />

          {activeConfirmedMeets.length === 0 ? (
            <EmptyState text="Nothing pending" />
          ) : (
            <div className="divide-y divide-slate-900/8 dark:divide-white/8">
              {activeConfirmedMeets.map((b) => {
                const locs = adminLiveLocations.filter((l) => l.bookingId === b.id);
                const win = getTrackingWindowState(b);
                const comp = companions.find((c) => c.id === b.companionId);
                return (
                  <div
                    key={b.id}
                    className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-bold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                        <span>{b.customerName}</span>
                        <span className="text-slate-400">↔</span>
                        <span>{b.companionName}</span>
                        <GreenVerifiedTick
                          verified={comp?.approvalStatus === 'approved'}
                          size="sm"
                        />
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center gap-1.5">
                        <MapPin size={13} className="text-[#7C5CFF]" />
                        <span>{b.meetingPlace}</span>
                        <span>· {b.date} {b.timeSlot}</span>
                        <span className="px-2 py-0.5 rounded-full glass-subtle font-semibold capitalize">
                          {b.trackingStatus || win.phase}
                        </span>
                      </div>
                      {locs.length > 0 && (
                        <div className="text-[11px] text-emerald-700 dark:text-emerald-300">
                          {locs
                            .map(
                              (l) =>
                                `${l.displayName}: updated ${formatRelativeSecondsAgo(l.updatedAt)}`
                            )
                            .join(' · ')}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo('sos_reports')}
                      className="px-3.5 py-2 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs font-bold cursor-pointer shrink-0"
                    >
                      Open SOS
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* SUB-PAGE: REFUNDS & DISPUTES */}
      {page === 'refunds' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <ArrowCounterClockwise size={18} weight="duotone" className="text-orange-400" />
              Refund Requests ({refunds.length})
            </h2>
          </div>
          {refunds.length === 0 ? (
            <EmptyState text="No refund requests yet" />
          ) : (
            <div className="space-y-3">
              {refunds.map((rf) => (
                <div key={rf.id} className="rounded-[20px] glass-subtle p-4 space-y-2.5 border border-white/15">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                        {rf.customerName} → {rf.partnerName}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300">
                        Booking <span className="font-mono">{rf.bookingId}</span> · Requested by {rf.requestedBy} · {rf.refundPercent}% policy
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        Reason: {rf.reason}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-base font-extrabold text-slate-900 dark:text-white tabular-nums">
                        {formatCurrencyINR(rf.amount)}
                      </div>
                      <span className="text-[11px] font-bold uppercase text-[#7C5CFF] dark:text-[#d1c7ff]">
                        {rf.status}
                      </span>
                    </div>
                  </div>
                  {rf.refundUtr && (
                    <div className="text-xs font-mono text-emerald-500">Refund UTR: {rf.refundUtr}</div>
                  )}
                  {rf.status !== 'refunded' && rf.status !== 'rejected' && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={refundUtrDrafts[rf.id] ?? ''}
                          onChange={(e) =>
                            setRefundUtrDrafts((p) => ({ ...p, [rf.id]: e.target.value }))
                          }
                          placeholder="Refund UTR (for Mark Refunded)"
                          className="glass-input h-9 px-3 rounded-xl text-xs flex-1 min-w-[180px]"
                        />
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(refundReverseWallet[rf.id])}
                            onChange={(e) =>
                              setRefundReverseWallet((p) => ({ ...p, [rf.id]: e.target.checked }))
                            }
                            className="accent-rose-500"
                          />
                          Reverse partner wallet credit
                        </label>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {rf.status === 'requested' && (
                          <button
                            type="button"
                            onClick={() => adminUpdateRefund(rf.id, 'approved')}
                            className="px-3.5 py-1.5 rounded-xl bg-sky-600 text-white text-xs font-bold cursor-pointer"
                          >
                            Approve
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            adminUpdateRefund(rf.id, 'refunded', {
                              refundUtr: refundUtrDrafts[rf.id]?.trim(),
                              reverseWallet: Boolean(refundReverseWallet[rf.id]),
                            })
                          }
                          className="px-3.5 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Mark Refunded
                        </button>
                        <button
                          type="button"
                          onClick={() => adminUpdateRefund(rf.id, 'rejected')}
                          className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-PAGE: ERROR LOGS */}
      {page === 'error_logs' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Bug size={18} weight="duotone" className="text-rose-400" />
              Scrubbed Error Logs ({errorLogs.length})
            </h2>
            {errorLogs.length > 0 && (
              <button
                type="button"
                onClick={adminClearErrorLogs}
                className="px-3.5 py-1.5 rounded-xl bg-rose-600 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash size={14} /> Clear Logs
              </button>
            )}
          </div>
          {errorLogs.length === 0 ? (
            <EmptyState text="No client errors logged" />
          ) : (
            <div className="space-y-2.5 max-h-[520px] overflow-y-auto pr-1">
              {errorLogs.map((log) => (
                <div key={log.id} className="rounded-2xl glass-subtle p-3.5 text-xs space-y-1 border border-white/10">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold uppercase text-rose-400">{log.source}</span>
                    <span className="text-[11px] text-slate-400">
                      {log.appVersion} · {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <div className="font-semibold text-slate-900 dark:text-white break-words">
                    {log.message}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Route: {log.route || '/'} · Severity: {log.severity}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-PAGE: SYSTEM SELF-CHECK */}
      {page === 'self_check' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <Heartbeat size={18} weight="duotone" className="text-cyan-400" />
                Production Self-Check
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Verifies live Firestore rules, UPI configuration, App Check status, upload fallback, and partner rate bounds.
              </p>
            </div>
            <button
              type="button"
              disabled={runningSelfCheck}
              onClick={runSelfCheck}
              className="btn-gradient-primary px-5 min-h-[42px] text-xs font-extrabold cursor-pointer disabled:opacity-60"
            >
              {runningSelfCheck ? 'Running checks...' : 'Run Self-check'}
            </button>
          </div>
          {selfCheckResults.length === 0 ? (
            <EmptyState text="Tap Run Self-check to test your live configuration." />
          ) : (
            <div className="space-y-2.5">
              {selfCheckResults.map((res) => (
                <div
                  key={res.id}
                  className={`rounded-2xl p-3.5 border text-xs flex items-start justify-between gap-3 ${
                    res.status === 'pass'
                      ? 'bg-emerald-500/12 border-emerald-400/40'
                      : res.status === 'fail'
                        ? 'bg-rose-500/12 border-rose-400/40'
                        : 'bg-amber-500/12 border-amber-400/40'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-extrabold text-slate-900 dark:text-white">{res.label}</div>
                    <div className="text-slate-600 dark:text-slate-300">{res.detail}</div>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase shrink-0 ${
                      res.status === 'pass'
                        ? 'bg-emerald-500 text-slate-950'
                        : res.status === 'fail'
                          ? 'bg-rose-500 text-white'
                          : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {res.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SUB-PAGE: PLATFORM SETTINGS & CITY ALERTS */}
      {page === 'settings' && (
        <div className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-6">
          <div className="p-4 rounded-[20px] glass-subtle space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} weight="duotone" className="text-[#6344f5] dark:text-[#b4a4ff]" />
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Platform Payment UPI ID</h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              All customers immediately see this UPI ID on checkout QR codes and deep links. Changes are logged permanently.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-lg">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Active UPI ID
                </label>
                <input
                  type="text"
                  value={newUpiId}
                  onChange={(e) => {
                    setNewUpiId(e.target.value);
                    setConfirmingUpi(false);
                  }}
                  placeholder="yourname@okicici"
                  className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                  Payee Display Name
                </label>
                <input
                  type="text"
                  value={newPayeeName}
                  onChange={(e) => setNewPayeeName(e.target.value)}
                  className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
                />
              </div>
            </div>

            {!confirmingUpi ? (
              <button
                type="button"
                onClick={() => setConfirmingUpi(true)}
                className="glass-btn min-h-[42px] px-5 rounded-[14px] bg-[#6344f5] dark:bg-[#8b74ff] text-white text-xs font-semibold cursor-pointer"
              >
                Review &amp; Update UPI ID
              </button>
            ) : (
              <div className="p-3.5 rounded-[14px] bg-amber-500/15 border border-amber-500/30 space-y-2.5 max-w-lg">
                <p className="text-xs text-slate-900 dark:text-white font-semibold">
                  Confirm changing UPI ID from <strong>{paymentConfig.upiId}</strong> to{' '}
                  <strong>{newUpiId}</strong>?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleConfirmUpiSave}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
                  >
                    Yes, Save Change
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingUpi(false)}
                    className="px-4 py-2 rounded-xl glass-subtle text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-slate-900/10 dark:border-white/10 space-y-2">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">
                UPI ID Change Log
              </h3>
              {paymentUpiLogs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">No changes logged yet.</p>
              ) : (
                <div className="space-y-1.5 text-xs">
                  {paymentUpiLogs.map((log) => (
                    <div key={log.id} className="flex flex-wrap justify-between gap-2 text-slate-600 dark:text-slate-300">
                      <span>
                        <strong>{log.oldValue}</strong> → <strong>{log.newValue}</strong>
                      </span>
                      <span className="text-[11px] tabular-nums">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleSaveLimits} className="p-4 rounded-[20px] glass-subtle space-y-4 max-w-lg">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Partner Hourly Rate Limits</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Min Rate (₹/hr)</label>
                <input type="number" min={100} value={minRate} onChange={(e) => setMinRate(e.target.value)} className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm tabular-nums" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Max Rate (₹/hr)</label>
                <input type="number" min={100} value={maxRate} onChange={(e) => setMaxRate(e.target.value)} className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm tabular-nums" />
              </div>
            </div>
            <button type="submit" className="glass-btn min-h-[42px] px-5 rounded-[14px] bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer">
              Save Rate Limits
            </button>
          </form>

          <div className="p-4 rounded-[20px] glass-subtle space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-white">
              <Bell size={17} weight="duotone" className="text-[#7C5CFF]" />
              City Launch Alerts ({cityAlerts.length})
            </div>
            {cityAlerts.length === 0 ? (
              <EmptyState text="Nothing pending" />
            ) : (
              <div className="divide-y divide-slate-900/8 dark:divide-white/8">
                {cityAlerts.map((a) => (
                  <div key={a.id} className="py-2 flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-800 dark:text-slate-100">
                      {a.city} ({a.district}) — {a.email || a.userId}
                    </span>
                    <span className="text-slate-500">{new Date(a.createdAt).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {isAdmin && (() => {
            const domainInfo = getDomainAuthorizationStatus(lastAuthErrorCode);
            return (
              <div className="p-3.5 rounded-[16px] glass-subtle">
                <p
                  data-testid="admin-settings-auth-debug-line"
                  className="text-[11px] font-mono text-slate-600 dark:text-slate-300 leading-relaxed break-words"
                >
                  Auth debug: provider={authStatus.providerId} · emailVerified={authStatus.emailVerified ? 'true' : 'false'} · domain={domainInfo.hostname} · domainAuthorized={domainInfo.authorized ? 'true' : 'false'}
                </p>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}

function ActiveMeetsMap({
  bookings,
  liveLocations,
}: {
  bookings: Booking[];
  liveLocations: LiveLocationDoc[];
}) {
  const elRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!elRef.current || mapRef.current) return;
    const map = L.map(elRef.current, { center: [11.1271, 78.6569], zoom: 7, scrollWheelZoom: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    const layer = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerRef.current = layer;
    window.setTimeout(() => map.invalidateSize(), 150);
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];

    for (const b of bookings) {
      const venue = findVenueByName(b.meetingPlace, b.companionCity);
      if (venue) {
        const vIcon = L.divIcon({
          className: '',
          html: `<div style="width:28px;height:28px;border-radius:10px;background:#7C5CFF;border:2px solid #fff;color:#fff;font-weight:800;font-size:11px;display:flex;align-items:center;justify-content:center;">P</div>`,
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        });
        L.marker([venue.lat, venue.lng], { icon: vIcon })
          .bindTooltip(`${venue.name} (${b.customerName} & ${b.companionName})`)
          .addTo(layer);
        bounds.push([venue.lat, venue.lng]);
      }
    }

    for (const loc of liveLocations) {
      const pIcon = L.divIcon({
        className: '',
        html: `<div style="width:32px;height:32px;border-radius:999px;background:#22C55E;border:2.5px solid #fff;box-shadow:0 0 12px rgba(34,197,94,0.65);color:#fff;font-weight:800;font-size:12px;display:flex;align-items:center;justify-content:center;">${loc.displayName.charAt(0).toUpperCase()}</div>`,
        iconSize: [32, 32],
        iconAnchor: [16, 16],
      });
      L.marker([loc.lat, loc.lng], { icon: pIcon })
        .bindTooltip(`${loc.displayName} (${formatRelativeSecondsAgo(loc.updatedAt)})`)
        .addTo(layer);
      bounds.push([loc.lat, loc.lng]);
    }

    if (bounds.length === 1) map.setView(bounds[0], 14);
    else if (bounds.length > 1) map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
  }, [bookings, liveLocations]);

  return (
    <div className="w-full h-64 sm:h-72 rounded-[20px] overflow-hidden border border-white/35 dark:border-white/15 bg-slate-200/60 dark:bg-slate-900/60 z-0">
      <div ref={elRef} className="w-full h-full" />
    </div>
  );
}

function FilterToolbar({
  search,
  onSearch,
  placeholder,
  filter,
  onFilter,
  options,
}: {
  search: string;
  onSearch: (v: string) => void;
  placeholder: string;
  filter: string;
  onFilter: (v: string) => void;
  options: [string, string][];
}) {
  return (
    <div className="space-y-3">
      <div className="relative">
        <MagnifyingGlass
          size={16}
          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
        />
        <input
          type="search"
          value={search}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={placeholder}
          className="glass-input w-full h-11 pl-9 pr-3.5 rounded-[14px] text-sm"
        />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {options.map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => onFilter(val)}
            className={`px-3.5 min-h-[34px] rounded-full text-xs font-bold cursor-pointer ${
              filter === val
                ? 'bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] text-white shadow-sm'
                : 'glass-subtle text-slate-700 dark:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  tone = 'text-slate-950 dark:text-white',
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="glass-tint-sky rounded-[26px] p-4">
      <div className="text-xs font-bold text-slate-700 dark:text-white/75">{label}</div>
      <div className={`font-dot-num text-2xl sm:text-3xl font-bold mt-1 leading-tight ${tone}`}>
        {value}
      </div>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-center">
      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#7C5CFF] to-[#FF4FA3] text-white flex items-center justify-center shadow-md">
        <CheckCircle size={24} weight="duotone" />
      </div>
      <p className="text-sm font-bold text-slate-600 dark:text-slate-300">{text}</p>
    </div>
  );
}

function NameMatchBadge({
  status,
  score,
}: {
  status: 'match' | 'partial' | 'mismatch';
  score?: number;
}) {
  const cls =
    status === 'match'
      ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-700 dark:text-emerald-300'
      : status === 'partial'
        ? 'bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-200'
        : 'bg-rose-500/15 border-rose-500/35 text-rose-700 dark:text-rose-300';
  const label = status === 'match' ? 'Match' : status === 'partial' ? 'Partial' : 'Mismatch';
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-extrabold tabular-nums ${cls}`}
    >
      {label}
      {typeof score === 'number' ? ` ${score}%` : ''}
    </span>
  );
}

function PartnerUpiReviewCard({
  verifiedName,
  payoutUpi,
  rejectReason,
  onRejectReasonChange,
  onCopy,
  onApprove,
  onReject,
}: {
  verifiedName?: string;
  payoutUpi: PartnerPayoutUpi | null;
  rejectReason: string;
  onRejectReasonChange: (val: string) => void;
  onCopy: (text: string, label: string) => void;
  onApprove: () => void;
  onReject: () => void;
}) {
  const state = resolveUpiApprovalState(payoutUpi, verifiedName);
  const approvalBadgeCls =
    state.effectiveApproval === 'approved'
      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
      : state.effectiveApproval === 'rejected'
        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30'
        : 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/30';
  const approvalLabel =
    state.effectiveApproval === 'approved'
      ? 'UPI Approved'
      : state.effectiveApproval === 'rejected'
        ? 'UPI Rejected'
        : 'Pending Review';

  return (
    <div className="rounded-[18px] glass-panel p-3.5 space-y-3 border border-white/35 dark:border-white/15">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-2 flex-wrap">
          <span>Payout UPI Name-Match Check</span>
          {state.match && payoutUpi?.holderName && (
            <NameMatchBadge status={state.match.status} score={state.match.score} />
          )}
        </div>
        {payoutUpi?.upiId && (
          <span className={`px-2.5 py-0.5 rounded-full border text-[10px] font-extrabold ${approvalBadgeCls}`}>
            {approvalLabel}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-xl glass-subtle p-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Verified ID name
          </div>
          <div className="font-bold text-slate-900 dark:text-white mt-0.5 break-words">
            {verifiedName || 'Not verified yet'}
          </div>
        </div>
        <div className="rounded-xl glass-subtle p-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            UPI holder name
          </div>
          <div className="font-bold text-slate-900 dark:text-white mt-0.5 break-words">
            {payoutUpi?.holderName || 'No payout UPI saved'}
          </div>
        </div>
        <div className="rounded-xl glass-subtle p-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            UPI ID
          </div>
          {payoutUpi?.upiId ? (
            <div className="mt-1">
              <LiquidCopy
                value={payoutUpi.upiId}
                size="sm"
                ariaLabel="Copy partner payout UPI ID"
              />
            </div>
          ) : (
            <div className="text-slate-500 dark:text-slate-400 mt-0.5">Not saved</div>
          )}
        </div>
      </div>

      {payoutUpi?.upiId && (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <input
            type="text"
            value={rejectReason}
            onChange={(e) => onRejectReasonChange(e.target.value)}
            placeholder="Reason required if rejecting UPI..."
            className="glass-input flex-1 h-9 px-3 rounded-xl text-xs"
          />
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onApprove}
              className="min-h-[36px] px-3.5 rounded-xl bg-emerald-600 text-white text-xs font-bold cursor-pointer"
            >
              Approve UPI
            </button>
            <button
              type="button"
              onClick={onReject}
              className="min-h-[36px] px-3.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
            >
              Reject UPI
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function PaymentScreenshotPreview({
  bookingId,
  screenshotRef,
  onZoom,
}: {
  bookingId: string;
  screenshotRef?: string;
  onZoom: (url: string) => void;
}) {
  const [resolved, setResolved] = useState<ResolvedPaymentScreenshot | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    let objectUrlToRevoke: string | null = null;
    setLoading(true);
    resolvePaymentScreenshot({ screenshotRef, bookingId })
      .then((res) => {
        if (!active) {
          if (res?.isObjectUrl) URL.revokeObjectURL(res.url);
          return;
        }
        if (res?.isObjectUrl) objectUrlToRevoke = res.url;
        setResolved(res);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      if (objectUrlToRevoke) URL.revokeObjectURL(objectUrlToRevoke);
    };
  }, [bookingId, screenshotRef]);

  if (loading) {
    return <div className="text-xs text-slate-500 dark:text-slate-400">Loading payment screenshot...</div>;
  }

  if (!resolved) {
    return (
      <div className="text-xs text-slate-500 dark:text-slate-400">
        No screenshot attached (verify using UTR above).
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-3">
      <button
        type="button"
        onClick={() => onZoom(resolved.url)}
        className="group relative overflow-hidden rounded-xl border border-slate-900/10 dark:border-white/15 bg-black/10 cursor-pointer shrink-0"
      >
        <img
          src={resolved.url}
          alt={`Payment proof for ${bookingId}`}
          className="w-24 h-24 object-cover transition-transform group-hover:scale-105"
        />
      </button>
      <div className="space-y-1 text-xs">
        <div className="font-semibold text-slate-800 dark:text-slate-100">
          Payment screenshot ({resolved.source === 'firestore' ? 'Stored securely' : 'Cloud Storage'})
        </div>
        <button
          type="button"
          onClick={() => onZoom(resolved.url)}
          className="inline-flex items-center gap-1 font-semibold text-[#6344f5] dark:text-[#b4a4ff] hover:underline cursor-pointer"
        >
          View full screenshot <ArrowSquareOut size={13} />
        </button>
      </div>
    </div>
  );
}
