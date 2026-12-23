import { useEffect, useState, type ComponentType, type FormEvent } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  CalendarCheck2,
  ChevronRight,
  Edit3,
  FileText,
  IndianRupee,
  Lock,
  LogOut,
  PhoneCall,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  TrendingUp,
  UserCheck,
  Wallet as WalletIcon,
} from 'lucide-react';
import { ArrowsClockwise } from '@phosphor-icons/react';
import { ElasticSlider, SubmitMorph, ThemeToggle } from './glass';
import {
  APP_CONFIG,
  CITIES,
  PLATONIC_ACTIVITIES,
  PRIVACY_NOTICE_TEXT,
  SETUP_INSTRUCTIONS,
  TN_DISTRICTS,
  WEEKDAYS,
  getCitiesForDistrict,
  getDistrictForCity,
} from '../config/appConfig';
import { useVeloPal } from '../context/VeloPalContext';
import { getDomainAuthorizationStatus } from '../services/authStatus';
import type { PartnerKycSubmission, ProfileSubPage } from '../types/velopal';
import {
  formatCurrencyINR,
  getProfileMenuConfig,
  isLivenessCodeExpired,
  maskUpiId,
  resolveProfileSubPageAccess,
  resolveUpiApprovalState,
  SELFIE_VIDEO_UPLOAD_ERROR_MSG,
  validatePincode,
  validateUploadFile,
} from '../utils/velopalLogic';
import { EarningsChart } from './EarningsChart';
import { GreenVerifiedTick } from './GreenVerifiedTick';
import { PayoutUpiSheet } from './PayoutUpiSheet';
import { SelfieCaptureField } from './SelfieCaptureField';
import { SelfieVideoRecorder } from './SelfieVideoRecorder';
import { TermsGateCard } from './TermsGateCard';

interface ProfileViewProps {
  subPage: ProfileSubPage;
  onChangeSubPage: (page: ProfileSubPage) => void;
  onOpenBookings: () => void;
  onOpenAuth: () => void;
  onOpenSos: () => void;
  onOpenAdmin: () => void;
}

export function ProfileView({
  subPage,
  onChangeSubPage,
  onOpenBookings,
  onOpenAuth,
  onOpenSos,
  onOpenAdmin,
}: ProfileViewProps) {
  const {
    theme,
    toggleTheme,
    reduceEffects,
    toggleReduceEffects,
    profile,
    authStatus,
    lastAuthErrorCode,
    isAuthenticated,
    isAdmin,
    termsVersion,
    termsAcceptedAt,
    recordTermsAcceptance,
    myCompanionListing,
    myPartnerKyc,
    myLivenessCode,
    myPayoutUpi,
    payoutUpiLock,
    resolvedVerifiedName,
    requestLivenessCode,
    uploadSelfieVideo,
    effectivePartnerStatus,
    platformSettings,
    partnerStats,
    bookings,
    payouts,
    signOutUser,
    switchRole,
    updateProfileInfo,
    savePartnerPayoutUpi,
    saveCompanionListing,
    togglePartnerAvailability,
    updatePartnerHourlyRate,
    submitPartnerKyc,
    requestPayout,
    pushToast,
  } = useVeloPal();

  const [showSetup, setShowSetup] = useState(false);
  const [walletFlipped, setWalletFlipped] = useState(false);
  const [upiSheetOpen, setUpiSheetOpen] = useState(false);

  // Emergency contact & phone
  const [myPhone, setMyPhone] = useState(profile.phone || '');
  const [contactName, setContactName] = useState(profile.emergencyContactName || '');
  const [contactPhone, setContactPhone] = useState(profile.emergencyContactPhone || '');
  const [upiId, setUpiId] = useState(profile.upiId || '');
  const [withdrawAmount, setWithdrawAmount] = useState('');

  // Partner listing editor
  const initialCity = myCompanionListing?.city || profile.city || 'Chennai';
  const [compName, setCompName] = useState(myCompanionListing?.name || profile.displayName);
  const [compDistrict, setCompDistrict] = useState(
    myCompanionListing?.district || getDistrictForCity(initialCity)
  );
  const [compCity, setCompCity] = useState(initialCity);
  const [compArea, setCompArea] = useState(myCompanionListing?.area || profile.area || '');
  const [compRate, setCompRate] = useState(
    String(myCompanionListing?.hourlyRate || Math.max(platformSettings.minHourlyRate, 600))
  );
  const [quickRate, setQuickRate] = useState(
    String(myCompanionListing?.hourlyRate || Math.max(platformSettings.minHourlyRate, 600))
  );
  const [compTagline, setCompTagline] = useState(
    myCompanionListing?.tagline || 'Friendly partner for coffee, city walks & local events'
  );
  const [compBio, setCompBio] = useState(myCompanionListing?.bio || '');
  const [compLanguages, setCompLanguages] = useState(
    myCompanionListing?.languages?.join(', ') || 'Tamil, English'
  );
  const [compInterests, setCompInterests] = useState(
    myCompanionListing?.interests?.join(', ') || 'Coffee, Books, Culture'
  );
  const [compActivities, setCompActivities] = useState<string[]>(
    myCompanionListing?.activities?.length ? myCompanionListing.activities : ['Coffee & Chat', 'City Walk']
  );
  const [compDays, setCompDays] = useState<string[]>(
    myCompanionListing?.availabilityDays?.length ? myCompanionListing.availabilityDays : ['Sat', 'Sun']
  );
  const [compAvailable, setCompAvailable] = useState<boolean>(myCompanionListing?.isAvailable ?? true);
  const [compFacePhoto, setCompFacePhoto] = useState<string>(
    myCompanionListing?.facePhoto || myCompanionListing?.photoUrl || ''
  );
  const [removeCompFacePhoto, setRemoveCompFacePhoto] = useState(false);
  const [savingListing, setSavingListing] = useState(false);

  // Partner Onboarding & ID Verification (KYC)
  const [kycDocType, setKycDocType] = useState<PartnerKycSubmission['docType']>('aadhaar');
  const [idProofFile, setIdProofFile] = useState<File | null>(null);
  const [addressProofFile, setAddressProofFile] = useState<File | null>(null);
  const [selfieVideoBlob, setSelfieVideoBlob] = useState<Blob | null>(null);
  const [selfieVideoDuration, setSelfieVideoDuration] = useState(0);
  const [uploadedSelfieUrl, setUploadedSelfieUrl] = useState(myPartnerKyc?.selfieVideoUrl || '');
  const [uploadedSelfieAt, setUploadedSelfieAt] = useState(myPartnerKyc?.selfieVideoUploadedAt || '');
  const [submittedCodeMeta, setSubmittedCodeMeta] = useState<{
    id?: string;
    code: string;
    createdAt: string;
    expiresAt: string;
  } | null>(null);
  const [requestingCode, setRequestingCode] = useState(false);
  const [livenessCodeError, setLivenessCodeError] = useState('');
  const [kycAddress, setKycAddress] = useState(myPartnerKyc?.fullAddress || '');
  const [kycCity, setKycCity] = useState(myPartnerKyc?.city || profile.city || 'Chennai');
  const [kycPincode, setKycPincode] = useState(myPartnerKyc?.pincode || '');
  const [kycError, setKycError] = useState('');
  const [submittingKyc, setSubmittingKyc] = useState(false);
  const [kycUploadProgress, setKycUploadProgress] = useState(0);

  useEffect(() => {
    setMyPhone(profile.phone || '');
    setContactName(profile.emergencyContactName || '');
    setContactPhone(profile.emergencyContactPhone || '');
    setUpiId(profile.upiId || '');
  }, [profile.phone, profile.emergencyContactName, profile.emergencyContactPhone, profile.upiId]);

  useEffect(() => {
    if (!myCompanionListing) return;
    setCompName(myCompanionListing.name);
    setCompDistrict(myCompanionListing.district || getDistrictForCity(myCompanionListing.city));
    setCompCity(myCompanionListing.city);
    setCompArea(myCompanionListing.area);
    setCompRate(String(myCompanionListing.hourlyRate));
    setQuickRate(String(myCompanionListing.hourlyRate));
    setCompTagline(myCompanionListing.tagline);
    setCompBio(myCompanionListing.bio);
    setCompLanguages(myCompanionListing.languages.join(', '));
    setCompInterests(myCompanionListing.interests.join(', '));
    setCompActivities(myCompanionListing.activities);
    setCompDays(myCompanionListing.availabilityDays);
    setCompAvailable(myCompanionListing.isAvailable);
    const resolvedPhoto = myCompanionListing.facePhoto || myCompanionListing.photoUrl || '';
    if (resolvedPhoto) {
      setCompFacePhoto(resolvedPhoto);
      setRemoveCompFacePhoto(false);
    }
  }, [myCompanionListing]);

  useEffect(() => {
    if (!myPartnerKyc) return;
    setKycDocType(myPartnerKyc.docType);
    setKycAddress(myPartnerKyc.fullAddress);
    setKycCity(myPartnerKyc.city || 'Chennai');
    setKycPincode(myPartnerKyc.pincode);
    if (myPartnerKyc.selfieVideoUrl && !uploadedSelfieUrl) {
      setUploadedSelfieUrl(myPartnerKyc.selfieVideoUrl);
    }
    if (myPartnerKyc.selfieVideoUploadedAt && !uploadedSelfieAt) {
      setUploadedSelfieAt(myPartnerKyc.selfieVideoUploadedAt);
    }
  }, [myPartnerKyc, uploadedSelfieUrl, uploadedSelfieAt]);

  const kycStatus = effectivePartnerStatus;
  const rejectionReason = myPartnerKyc?.rejectionReason || profile.partnerRejectionReason || '';
  const submittedAt = myPartnerKyc?.updatedAt || profile.partnerSubmittedAt;

  const openPage = (page: ProfileSubPage) => {
    const access = resolveProfileSubPageAccess(page, profile.role, kycStatus);
    if (!access.allowed) {
      pushToast(access.message || 'Available after admin approval', 'warning');
      onChangeSubPage('menu');
      return;
    }
    onChangeSubPage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const kycBadgeMap = {
    not_submitted: { label: 'Not submitted', cls: 'text-slate-600 dark:text-slate-300' },
    pending: { label: 'Under review', cls: 'text-amber-700 dark:text-amber-300' },
    approved: { label: 'Verified', cls: 'text-emerald-700 dark:text-emerald-300' },
    rejected: { label: 'Rejected', cls: 'text-rose-700 dark:text-rose-300' },
  };

  const termsAcceptedCurrent =
    termsVersion === APP_CONFIG.termsVersion && Boolean(termsAcceptedAt);

  const toggleItem = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleSaveSafety = async (e: FormEvent) => {
    e.preventDefault();
    await updateProfileInfo({
      phone: myPhone,
      emergencyContactName: contactName,
      emergencyContactPhone: contactPhone,
      upiId,
    });
  };

  const upiState = resolveUpiApprovalState(myPayoutUpi, resolvedVerifiedName);

  const handleWithdraw = async (e: FormEvent) => {
    e.preventDefault();
    const amt = Number(withdrawAmount);
    if (!myPayoutUpi?.upiId) {
      pushToast('Add your payout UPI first', 'warning');
      setUpiSheetOpen(true);
      return;
    }
    if (!upiState.canWithdraw) {
      pushToast(upiState.withdrawBlockReason || 'Admin approval required before withdrawing.', 'warning');
      return;
    }
    await requestPayout(amt);
    setWithdrawAmount('');
  };

  const handleQuickRateSave = async (e: FormEvent) => {
    e.preventDefault();
    await updatePartnerHourlyRate(Number(quickRate));
  };

  const handleSaveCompanion = async (e: FormEvent) => {
    e.preventDefault();
    if (!compDistrict.trim() || !compCity.trim() || !compArea.trim()) {
      pushToast('Please select your district, city, and area/locality.', 'error');
      return;
    }
    if (!compBio.trim()) {
      pushToast('Please add a short bio about yourself.', 'error');
      return;
    }
    if (!compFacePhoto || removeCompFacePhoto) {
      pushToast('Please add a clear face photo before saving your listing.', 'error');
      return;
    }
    setSavingListing(true);
    try {
      await saveCompanionListing({
        name: compName.trim() || profile.displayName,
        city: compCity,
        district: compDistrict,
        area: compArea.trim(),
        tagline: compTagline.trim(),
        bio: compBio.trim(),
        hourlyRate: Number(compRate),
        languages: compLanguages.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 8),
        interests: compInterests.split(',').map((s) => s.trim()).filter(Boolean).slice(0, 10),
        activities: compActivities.length > 0 ? compActivities : ['Coffee & Chat'],
        availabilityDays: compDays.length > 0 ? compDays : ['Sat', 'Sun'],
        isAvailable: compAvailable,
        photoUrl: myCompanionListing?.photoUrl,
        facePhoto: compFacePhoto,
        removeFacePhoto: removeCompFacePhoto,
      });
    } finally {
      setSavingListing(false);
    }
  };

  const handlePickImage = (file: File | null, setter: (f: File | null) => void, label: string) => {
    setKycError('');
    if (!file) {
      setter(null);
      return;
    }
    const check = validateUploadFile(file, 'image');
    if (!check.valid) {
      setKycError(`${label}: ${check.error}`);
      setter(null);
      return;
    }
    setter(file);
  };

  const handleSubmitKyc = async (e: FormEvent) => {
    e.preventDefault();
    setKycError('');
    if (!isAuthenticated) {
      setKycError('Please sign in with a verified account before submitting KYC.');
      return;
    }
    if (!termsAcceptedCurrent) {
      setKycError('Please scroll through and accept the Terms & Conditions first (Step 1).');
      return;
    }
    const hasUploadedVideo = Boolean(uploadedSelfieUrl);
    if (!hasUploadedVideo && !selfieVideoBlob) {
      setKycError('Please record and submit your live 8–10 second selfie video reading your 6-digit code (Step 2).');
      return;
    }
    const activeCode = submittedCodeMeta || myLivenessCode;
    if (!hasUploadedVideo && (!activeCode || isLivenessCodeExpired(activeCode.expiresAt))) {
      setKycError('Your 6-digit liveness code expired. Tap Generate 6-Digit Code and re-record.');
      return;
    }
    if (!idProofFile) {
      setKycError('Please upload your masked ID proof photo (Step 3).');
      return;
    }
    if (!addressProofFile) {
      setKycError('Please upload your address proof photo (Step 4).');
      return;
    }
    if (!kycAddress.trim()) {
      setKycError('Please type your full residential address.');
      return;
    }
    const pinCheck = validatePincode(kycPincode);
    if (!pinCheck.valid) {
      setKycError(pinCheck.error || 'Invalid pincode.');
      return;
    }

    setSubmittingKyc(true);
    setKycUploadProgress(5);
    try {
      const ok = await submitPartnerKyc({
        docType: kycDocType,
        idProofFile,
        addressProofFile,
        selfieVideoBlob,
        selfieVideoUrl: uploadedSelfieUrl || undefined,
        selfieVideoUploadedAt: uploadedSelfieAt || undefined,
        selfieVideoDurationSec: selfieVideoDuration || myPartnerKyc?.selfieVideoDurationSec || 0,
        livenessCode: activeCode?.code,
        livenessCodeId: activeCode?.id,
        livenessCodeCreatedAt: activeCode?.createdAt,
        livenessCodeExpiresAt: activeCode?.expiresAt,
        fullAddress: kycAddress.trim(),
        district: getDistrictForCity(kycCity),
        city: kycCity,
        pincode: pinCheck.normalized,
        termsVersion: termsVersion || APP_CONFIG.termsVersion,
        termsAcceptedAt: termsAcceptedAt || new Date().toISOString(),
        onProgress: (pct) => setKycUploadProgress(pct),
      });
      if (ok) {
        setIdProofFile(null);
        setAddressProofFile(null);
        setSelfieVideoBlob(null);
      } else {
        setKycError(SELFIE_VIDEO_UPLOAD_ERROR_MSG);
      }
    } catch {
      setKycError(SELFIE_VIDEO_UPLOAD_ERROR_MSG);
    } finally {
      setSubmittingKyc(false);
    }
  };

  const menuCatalog: Record<
    'my_bookings' | 'become_partner' | Exclude<ProfileSubPage, 'menu'>,
    {
      title: string;
      subtitle: string;
      icon: ComponentType<{ className?: string }>;
      badge?: string;
      badgeCls?: string;
    }
  > = {
    my_bookings: {
      title: 'My Bookings',
      subtitle: 'View requests, UPI payments & outing history',
      icon: Calendar,
      badge: bookings.length > 0 ? `${bookings.length}` : undefined,
    },
    become_partner: {
      title: 'Become a Partner',
      subtitle: 'Verify your identity to start hosting platonic outings',
      icon: Sparkles,
      badge: 'Start',
      badgeCls: 'text-[#6344f5] dark:text-[#b4a4ff]',
    },
    partner_dashboard: {
      title: 'Partner Dashboard',
      subtitle: 'Bookings, earnings, rating & chart',
      icon: TrendingUp,
      badge: kycStatus === 'approved' ? `${partnerStats.totalBookings} bookings` : undefined,
    },
    wallet: {
      title: 'Wallet',
      subtitle: 'Available balance, withdrawals & payout history',
      icon: WalletIcon,
      badge: kycStatus === 'approved' ? formatCurrencyINR(partnerStats.availableBalance) : undefined,
    },
    edit_listing: {
      title: 'Edit Your Partner Listing',
      subtitle: 'District, city, face photo, bio & hourly rate',
      icon: Edit3,
      badge:
        kycStatus === 'approved'
          ? myCompanionListing
            ? myCompanionListing.isAvailable
              ? 'Available'
              : 'Paused'
            : 'Set up'
          : undefined,
    },
    id_verification: {
      title: 'ID Verification',
      subtitle:
        kycStatus === 'pending' && submittedAt
          ? `Under review · ${new Date(submittedAt).toLocaleString()}`
          : kycStatus === 'rejected'
            ? 'Rejected · Tap to review reason & resubmit'
            : 'Selfie video, masked ID & address proof',
      icon: UserCheck,
      badge: kycBadgeMap[kycStatus].label,
      badgeCls: kycBadgeMap[kycStatus].cls,
    },
    terms: {
      title: 'Terms & Conditions',
      subtitle: '18+, platonic rules, 15% fee & privacy notice',
      icon: FileText,
      badge: termsAcceptedCurrent ? 'Accepted' : 'Review',
    },
    emergency_contact: {
      title: 'Emergency Contact',
      subtitle: 'Trusted contact for hold-to-send SOS alerts',
      icon: PhoneCall,
      badge: profile.emergencyContactPhone ? 'Saved' : 'Add',
    },
  };

  const activeMenuConfig = getProfileMenuConfig(profile.role, kycStatus);

  // Shared sub-page header with Back button & Title
  const SubPageHeader = ({ title, subtitle }: { title: string; subtitle?: string }) => (
    <div className="glass-panel rounded-[24px] p-4 sm:p-5 flex items-center gap-3 w-full">
      <button
        type="button"
        onClick={() => openPage('menu')}
        aria-label="Back to Profile menu"
        className="w-10 h-10 rounded-[14px] glass-subtle flex items-center justify-center text-slate-800 dark:text-slate-100 shrink-0 cursor-pointer"
      >
        <ArrowLeft className="w-5 h-5" />
      </button>
      <div className="min-w-0">
        <h1 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white truncate">
          {title}
        </h1>
        {subtitle && (
          <p className="text-xs text-slate-600 dark:text-slate-300 truncate">{subtitle}</p>
        )}
      </div>
    </div>
  );

  // Strict render-level guard: impossible to render partner pages unless Partner Mode + approved
  const accessCheck = resolveProfileSubPageAccess(subPage, profile.role, kycStatus);
  const safeSubPage: ProfileSubPage = accessCheck.allowed ? subPage : 'menu';

  // ---- MAIN PROFILE MENU ----
  if (safeSubPage === 'menu') {
    const avatarSrc =
      myCompanionListing?.facePhoto || myCompanionListing?.photoUrl || profile.photoUrl || '';
    const initials = (profile.displayName || 'V')
      .split(' ')
      .map((s) => s[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();

    return (
      <div className="space-y-4 w-full animate-spring-in pb-24">
        {/* Top Account Summary */}
        <section className="glass-panel rounded-[26px] p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 w-full">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-14 h-14 rounded-[18px] overflow-hidden bg-gradient-to-br from-[#7C5CFF] to-[#FF4FA3] border-2 border-white/70 dark:border-white/25 shadow-md shrink-0 flex items-center justify-center text-white font-extrabold text-base">
              {avatarSrc ? (
                <img
                  src={avatarSrc}
                  alt={profile.displayName}
                  className="w-full h-full object-cover object-top"
                />
              ) : (
                initials
              )}
            </div>
            <div className="space-y-1 min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white truncate">
                  {profile.displayName}
                </h1>
                <GreenVerifiedTick verified={kycStatus === 'approved'} size="lg" />
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                {isAuthenticated ? profile.email : 'Not signed in'} ·{' '}
                <span className="capitalize">{profile.role === 'companion' ? 'Partner Mode' : 'Customer Mode'}</span>
              </p>
              {kycStatus === 'approved' && upiState.isVerifiedInName && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/12 border border-emerald-500/25 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 mt-0.5">
                  <GreenVerifiedTick verified size="sm" />
                  <span>UPI verified in your name</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ThemeToggle isDark={theme === 'dark'} onToggle={toggleTheme} />
            <button
              type="button"
              onClick={onOpenSos}
              className="sos-glass-btn min-h-[42px] px-4 rounded-full text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ShieldAlert className="w-4 h-4" /> SOS
            </button>
            {isAuthenticated ? (
              <button
                type="button"
                onClick={signOutUser}
                className="glass-btn min-h-[42px] px-3.5 rounded-[14px] glass-subtle text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4" /> Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="glass-btn min-h-[42px] px-4 rounded-[14px] bg-[#6344f5] dark:bg-[#8b74ff] text-white text-xs font-semibold cursor-pointer"
              >
                Sign In / Join
              </button>
            )}
          </div>
        </section>

        {/* Mode Switch */}
        <section className="glass-panel rounded-[26px] p-3 flex flex-wrap items-center justify-between gap-3 w-full">
          <div className="glass-segmented-track flex items-center gap-1 p-1 rounded-full w-full sm:w-auto">
            {([
              ['customer', 'Customer Mode'],
              ['companion', 'Partner Mode'],
            ] as const).map(([r, label]) => (
              <button
                key={r}
                type="button"
                onClick={() => switchRole(r)}
                className={`flex-1 sm:flex-none px-4 py-2 rounded-full text-xs font-bold cursor-pointer transition-all ${
                  profile.role === r
                    ? 'bg-white text-[#0b1024] shadow-md'
                    : 'text-slate-700 dark:text-white/75 hover:text-slate-950 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto justify-between sm:justify-end">
            <button
              type="button"
              onClick={() => setShowSetup((p) => !p)}
              className={`glass-btn min-h-[38px] px-3.5 rounded-[12px] glass-subtle text-xs font-semibold text-slate-800 dark:text-slate-100 inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                isAdmin ? 'flex-1 sm:flex-none' : 'w-full sm:w-auto'
              }`}
            >
              <BookOpen className="w-3.5 h-3.5" />
              Setup Guide
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="glass-btn flex-1 sm:flex-none min-h-[38px] px-3.5 rounded-[12px] bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Admin Dashboard
              </button>
            )}
          </div>
        </section>

        {showSetup && (
          <section className="glass-panel rounded-[24px] p-4 sm:p-5 space-y-3 w-full">
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Firebase, Storage, UPI &amp; SOS Setup
            </h2>
            <div className="space-y-2.5">
              {SETUP_INSTRUCTIONS.map((step) => (
                <div
                  key={step.title}
                  className="pb-2.5 border-b last:border-b-0 border-slate-900/8 dark:border-white/8"
                >
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">{step.title}</h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-relaxed">
                    {step.detail}
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Approval Gate Banners in Partner Mode */}
        {profile.role === 'companion' && kycStatus === 'not_submitted' && (
          <section className="glass-panel rounded-[22px] p-4 flex items-center justify-between gap-3 border border-[#6344f5]/25 dark:border-[#8b74ff]/30 w-full">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-9 h-9 rounded-[12px] bg-[#6344f5]/12 dark:bg-[#8b74ff]/20 text-[#6344f5] dark:text-[#c7bcff] flex items-center justify-center shrink-0">
                <UserCheck className="w-4 h-4" />
              </div>
              <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-100 leading-snug pt-1">
                Complete ID verification to unlock your partner features.
              </p>
            </div>
          </section>
        )}

        {profile.role === 'companion' && kycStatus === 'rejected' && (
          <section className="glass-panel rounded-[22px] p-4 space-y-3 border border-rose-500/30 bg-rose-500/8 w-full">
            <div className="space-y-1">
              <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                Verification Rejected
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                {rejectionReason
                  ? `Reason: ${rejectionReason}`
                  : 'Your previous verification submission was rejected. Please review and resubmit.'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openPage('id_verification')}
              className="glass-btn min-h-[40px] px-4 rounded-[12px] bg-rose-600 text-white text-xs font-semibold cursor-pointer"
            >
              Resubmit
            </button>
          </section>
        )}

        {/* Mode-Based Glass Menu List — Strictly Aligned Rows */}
        <nav aria-label="Profile sections" className="glass-panel rounded-[26px] divide-y divide-slate-900/8 dark:divide-white/10 overflow-hidden w-full">
          {activeMenuConfig.map(({ id, locked }) => {
            if (id === 'menu') return null;
            const item = menuCatalog[id];
            const Icon = item.icon;
            const handleRowClick = async () => {
              if (locked) {
                pushToast('Available after admin approval', 'warning');
                return;
              }
              if (id === 'my_bookings') {
                onOpenBookings();
                return;
              }
              if (id === 'become_partner') {
                await switchRole('companion');
                openPage('id_verification');
                return;
              }
              openPage(id);
            };
            return (
              <button
                key={id}
                type="button"
                onClick={handleRowClick}
                aria-disabled={locked}
                className={`w-full min-h-[72px] px-4 py-3.5 flex items-center gap-3.5 text-left transition-colors cursor-pointer ${
                  locked
                    ? 'opacity-55 hover:bg-white/20 dark:hover:bg-white/5'
                    : 'hover:bg-white/40 dark:hover:bg-white/5'
                }`}
              >
                <div className="w-10 h-10 rounded-[14px] glass-icon-circle flex items-center justify-center text-slate-900 dark:text-white shrink-0">
                  <Icon className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {item.title}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {locked ? 'Available after admin approval' : item.subtitle}
                  </div>
                </div>
                {item.badge && !locked && (
                  <span
                    className={`text-[11px] font-semibold shrink-0 hidden sm:inline tabular-nums ${
                      item.badgeCls || 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
                <div className="w-5 h-5 flex items-center justify-center shrink-0 text-slate-400">
                  {locked ? <Lock className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </div>
              </button>
            );
          })}
        </nav>

        {/* Display Preferences & App Version / Changelog */}
        <section className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-4 w-full">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-slate-900 dark:text-white">
                Reduce visual effects
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                Lowers glass blur and pauses heavy motion for smoother battery life.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={reduceEffects}
              aria-label="Reduce visual effects"
              onClick={toggleReduceEffects}
              className={`relative shrink-0 w-12 h-7 rounded-full transition-colors cursor-pointer ${
                reduceEffects
                  ? 'bg-[#7C5CFF]'
                  : 'bg-slate-300 dark:bg-white/20'
              }`}
            >
              <span
                className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                  reduceEffects ? 'translate-x-5' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="pt-3 border-t border-slate-900/10 dark:border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-slate-900 dark:text-white">
                App Version
              </span>
              <span className="px-2.5 py-0.5 rounded-full glass-subtle text-[11px] font-mono font-bold text-[#7C5CFF] dark:text-[#d1c7ff]">
                {APP_CONFIG.version}
              </span>
            </div>
            <div className="rounded-2xl glass-subtle p-3 text-xs space-y-1">
              <div className="flex items-center justify-between font-bold text-slate-800 dark:text-slate-100">
                <span>Latest Release</span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {APP_CONFIG.version}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                {APP_CONFIG.changelog}
              </p>
            </div>
          </div>

          {isAdmin && (() => {
            const domainInfo = getDomainAuthorizationStatus(lastAuthErrorCode);
            return (
              <div className="pt-3 border-t border-slate-900/10 dark:border-white/10">
                <p
                  data-testid="admin-auth-debug-line"
                  className="text-[11px] font-mono text-slate-600 dark:text-slate-300 leading-relaxed break-words"
                >
                  Auth debug: provider={authStatus.providerId} · emailVerified={authStatus.emailVerified ? 'true' : 'false'} · domain={domainInfo.hostname} · domainAuthorized={domainInfo.authorized ? 'true' : 'false'}
                </p>
              </div>
            );
          })()}
        </section>
      </div>
    );
  }

  // ---- SUB-PAGE: PARTNER DASHBOARD ----
  if (safeSubPage === 'partner_dashboard') {
    return (
      <div className="space-y-4 w-full animate-spring-in pb-24">
        <SubPageHeader
          title="Partner Dashboard"
          subtitle="Real-time stats calculated from confirmed bookings"
        />

        <section className="glass-panel rounded-[26px] p-4 sm:p-6 space-y-5 w-full">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className={`text-xs font-bold ${kycBadgeMap[kycStatus].cls}`}>
                Verification: {kycBadgeMap[kycStatus].label}
              </span>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {myCompanionListing?.approvalStatus === 'approved'
                  ? 'Your profile is live in customer search.'
                  : 'Complete ID Verification to go live in customer search.'}
              </p>
            </div>
            {myCompanionListing && (
              <button
                type="button"
                onClick={() => togglePartnerAvailability(!myCompanionListing.isAvailable)}
                className={`glass-btn min-h-[40px] px-4 rounded-[14px] text-xs font-semibold cursor-pointer ${
                  myCompanionListing.isAvailable
                    ? 'bg-emerald-600 text-white'
                    : 'glass-subtle text-slate-700 dark:text-slate-200'
                }`}
              >
                {myCompanionListing.isAvailable ? 'Available' : 'Unavailable'}
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatTile label="Total Bookings" value={String(partnerStats.totalBookings)} variant="indigo" icon={<CalendarCheck2 className="w-3.5 h-3.5" />} />
            <StatTile label="Completed" value={String(partnerStats.completedBookings)} variant="pink" />
            <StatTile label="Upcoming" value={String(partnerStats.upcomingBookings)} variant="indigo" />
            <StatTile label="Cancelled" value={String(partnerStats.cancelledBookings)} variant="red" />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <StatTile label="Total Earned" value={formatCurrencyINR(partnerStats.totalEarnings)} variant="pink" delta="85%" />
            <StatTile label="Pending Payout" value={formatCurrencyINR(partnerStats.pendingPayout)} variant="red" />
            <StatTile label="Available Balance" value={formatCurrencyINR(partnerStats.availableBalance)} variant="indigo" />
            <StatTile
              label="Rating"
              value={partnerStats.reviewCount > 0 ? `${partnerStats.averageRating.toFixed(1)} (${partnerStats.reviewCount})` : 'New'}
              variant="pink"
              icon={<Star className="w-3.5 h-3.5 text-amber-200 fill-amber-200" />}
            />
          </div>

          <div className="pt-2 border-t border-slate-900/8 dark:border-white/8">
            <EarningsChart partnerUid={profile.uid} bookings={bookings} />
          </div>
        </section>
      </div>
    );
  }

  // ---- SUB-PAGE: WALLET ----
  if (safeSubPage === 'wallet') {
    const hasPayoutUpi = Boolean(myPayoutUpi?.upiId);
    return (
      <div className="space-y-4 w-full animate-spring-in pb-24">
        <SubPageHeader
          title="Wallet"
          subtitle="Earnings after 15% platform commission & payouts"
        />

        <section className="glass-panel rounded-[28px] p-4 sm:p-6 space-y-5 w-full">
          {/* Interactive Credit-Card Style 3D Flip Wallet Card */}
          <div className="flip-card max-w-md mx-auto w-full">
            <button
              type="button"
              onClick={() => setWalletFlipped((prev) => !prev)}
              aria-label={walletFlipped ? 'Show card front balance' : 'Flip card to see earnings breakdown'}
              className={`flip-card-inner block w-full min-h-[212px] text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFD93D] rounded-[26px] ${
                walletFlipped ? 'is-flipped' : ''
              }`}
            >
              {/* FRONT FACE: Soft gradient glass blob card with fine grain + dot-matrix numerals */}
              <div className="flip-card-face wallet-blob-indigo-blue absolute inset-0 rounded-[32px] p-5 sm:p-6 text-white flex flex-col justify-between overflow-hidden">
                <div
                  aria-hidden="true"
                  className="grain-overlay absolute inset-0 opacity-[0.06] pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute -top-12 -right-12 w-44 h-44 rounded-full bg-cyan-300/35 blur-2xl pointer-events-none"
                />
                <div
                  aria-hidden="true"
                  className="absolute -bottom-14 -left-10 w-44 h-44 rounded-full bg-fuchsia-400/30 blur-2xl pointer-events-none"
                />
                <div className="relative z-10 flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span
                      aria-hidden="true"
                      className="w-10 h-7 rounded-lg bg-white/30 backdrop-blur-md border border-white/55 shadow-inner inline-flex flex-col justify-center gap-0.5 p-1"
                    >
                      <span className="h-px w-full bg-white/60" />
                      <span className="h-px w-full bg-white/60" />
                    </span>
                    <span className="text-[11px] font-extrabold tracking-[0.18em] uppercase text-white/95">
                      VeloPal Wallet
                    </span>
                  </div>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/20 backdrop-blur-md border border-white/40 text-[10px] font-extrabold uppercase tracking-wider">
                    <ArrowsClockwise className="w-3 h-3" weight="bold" />
                    Flip
                  </span>
                </div>

                <div className="relative z-10 space-y-0.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-white/80">
                    Available Balance
                  </div>
                  <div className="font-dot-num text-4xl sm:text-5xl font-bold tracking-tight drop-shadow-sm">
                    {formatCurrencyINR(partnerStats.availableBalance)}
                  </div>
                </div>

                <div className="relative z-10 flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-white/75">
                      Partner
                    </div>
                    <div className="text-sm font-extrabold truncate flex items-center gap-1.5">
                      <span className="truncate">{profile.displayName}</span>
                      <GreenVerifiedTick verified={kycStatus === 'approved'} size="sm" />
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-white/75">
                      Split
                    </div>
                    <div className="text-xs font-extrabold tabular-nums">85% / 15%</div>
                  </div>
                </div>
              </div>

              {/* BACK FACE */}
              <div
                className="flip-card-face flip-card-back absolute inset-0 rounded-[26px] p-5 sm:p-6 text-white flex flex-col justify-between overflow-hidden border border-white/45 shadow-2xl shadow-[#FF4D8D]/35"
                style={{
                  background:
                    'linear-gradient(135deg, #10142a 0%, #1c2952 52%, #0e3f45 100%)',
                }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-white/20 pb-2.5">
                  <span className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-[#2DE2A6]">
                    Earnings Breakdown
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 border border-white/25 text-[10px] font-extrabold uppercase">
                    <ArrowsClockwise className="w-3 h-3" weight="bold" />
                    Front
                  </span>
                </div>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-white/75">Total Earned (85%)</span>
                    <span className="font-extrabold tabular-nums text-[#2DE2A6]">
                      {formatCurrencyINR(partnerStats.totalEarnings)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-white/75">Pending Payout</span>
                    <span className="font-extrabold tabular-nums text-[#FFD93D]">
                      {formatCurrencyINR(partnerStats.pendingPayout)}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-white/75">Payout UPI</span>
                    <span className="font-mono font-bold truncate max-w-[180px]">
                      {myPayoutUpi?.upiId ? maskUpiId(myPayoutUpi.upiId) : 'Add below'}
                    </span>
                  </div>
                </div>

                <div className="text-[10.5px] text-white/70 leading-snug pt-1 border-t border-white/15">
                  Credits unlock automatically once admin verifies customer UPI proof. 15% safety fee retained.
                </div>
              </div>
            </button>
          </div>

          {/* Payout UPI Row */}
          <div className="rounded-[20px] glass-subtle p-4 space-y-3 border border-white/40 dark:border-white/15">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Payout UPI
                </div>
                {hasPayoutUpi ? (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                        {maskUpiId(myPayoutUpi?.upiId)}
                      </span>
                      {upiState.effectiveApproval === 'approved' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 px-2.5 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          <GreenVerifiedTick verified size="sm" />
                          UPI verified in your name
                        </span>
                      ) : upiState.effectiveApproval === 'rejected' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 border border-rose-500/30 px-2.5 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-300">
                          UPI Rejected
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-500/30 px-2.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300">
                          Pending Admin Review
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 flex flex-wrap gap-x-3 gap-y-0.5">
                      {myPayoutUpi?.holderName && (
                        <span>
                          UPI holder: <strong className="text-slate-900 dark:text-white">{myPayoutUpi.holderName}</strong>
                        </span>
                      )}
                      {resolvedVerifiedName && (
                        <span>
                          Verified ID name: <strong className="text-slate-900 dark:text-white">{resolvedVerifiedName}</strong>
                        </span>
                      )}
                    </div>
                  </>
                ) : (
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Add your UPI ID to receive withdrawals from admin.
                  </p>
                )}
                {!payoutUpiLock.allowed && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300 flex items-center gap-1">
                    <Lock className="w-3 h-3 shrink-0" />
                    {payoutUpiLock.reason}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setUpiSheetOpen(true)}
                className={`glass-btn min-h-[40px] px-4 rounded-[14px] text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 ${
                  hasPayoutUpi
                    ? 'glass-panel text-slate-900 dark:text-white'
                    : 'bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] text-white shadow-md'
                }`}
              >
                <Edit3 className="w-3.5 h-3.5" />
                {hasPayoutUpi ? 'Edit' : 'Add UPI ID'}
              </button>
            </div>

            {hasPayoutUpi && upiState.match && (
              <div
                className={`rounded-[14px] px-3.5 py-2.5 text-xs border flex flex-wrap items-center justify-between gap-2 ${
                  upiState.match.status === 'match'
                    ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-800 dark:text-emerald-200'
                    : upiState.match.status === 'partial'
                      ? 'bg-amber-500/14 border-amber-500/30 text-amber-800 dark:text-amber-200'
                      : 'bg-rose-500/14 border-rose-500/30 text-rose-800 dark:text-rose-200'
                }`}
              >
                <div className="font-semibold">
                  {upiState.match.status === 'match'
                    ? 'Name matches your ID'
                    : upiState.match.status === 'partial'
                      ? 'Name partly matches. Admin will review'
                      : "Name doesn't match your ID. Use a UPI ID registered in your own name."}
                  {upiState.effectiveApproval === 'rejected' && myPayoutUpi?.upiRejectionReason && (
                    <span className="block text-[11px] mt-0.5 font-normal">
                      Admin note: {myPayoutUpi.upiRejectionReason}
                    </span>
                  )}
                  {upiState.wasChangedAfterReview && (
                    <span className="block text-[11px] mt-0.5 font-normal">
                      You updated your UPI details. Withdrawals are paused until admin reviews the change.
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-white/40 dark:bg-black/25 tabular-nums shrink-0">
                  {upiState.match.score}% match
                </span>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <StatTile label="Available Balance" value={formatCurrencyINR(partnerStats.availableBalance)} variant="indigo" />
            <StatTile label="Pending Payout" value={formatCurrencyINR(partnerStats.pendingPayout)} variant="red" />
            <StatTile label="Total Earned" value={formatCurrencyINR(partnerStats.totalEarnings)} variant="pink" delta="85%" />
          </div>

          <form onSubmit={handleWithdraw} className="space-y-3 pt-3 border-t border-slate-900/8 dark:border-white/8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-slate-900 dark:text-white">Request Withdrawal</h2>
              {hasPayoutUpi && (
                <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                  To: {maskUpiId(myPayoutUpi?.upiId)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="number"
                min={APP_CONFIG.minWithdrawalAmount}
                value={withdrawAmount}
                onChange={(e) => setWithdrawAmount(e.target.value)}
                placeholder={`Min ₹${APP_CONFIG.minWithdrawalAmount}`}
                className="glass-input h-11 px-3.5 rounded-[14px] text-sm tabular-nums w-full"
              />
              {hasPayoutUpi ? (
                <button
                  type="submit"
                  disabled={!upiState.canWithdraw || partnerStats.availableBalance < APP_CONFIG.minWithdrawalAmount}
                  className="glass-btn min-h-[44px] rounded-[14px] bg-[#6344f5] dark:bg-[#8b74ff] text-white text-xs font-semibold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  Withdraw to {maskUpiId(myPayoutUpi?.upiId)}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setUpiSheetOpen(true)}
                  className="glass-btn min-h-[44px] rounded-[14px] glass-subtle border border-amber-500/35 text-amber-800 dark:text-amber-200 text-xs font-semibold cursor-pointer"
                >
                  Add your payout UPI first
                </button>
              )}
            </div>
            {hasPayoutUpi && !upiState.canWithdraw && upiState.withdrawBlockReason && (
              <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                {upiState.withdrawBlockReason}
              </p>
            )}
          </form>

          <div className="space-y-2 pt-3 border-t border-slate-900/8 dark:border-white/8">
            <h2 className="text-sm font-bold text-slate-900 dark:text-white">Payout History</h2>
            {payouts.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                No payouts requested yet.
              </p>
            ) : (
              <div className="divide-y divide-slate-900/8 dark:divide-white/8">
                {payouts.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0 space-y-0.5">
                      <div className="font-mono font-semibold text-slate-900 dark:text-white truncate">
                        {maskUpiId(p.upiId)}
                      </div>
                      <div className="text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                        <span>{new Date(p.createdAt).toLocaleDateString()}</span>
                        {p.status === 'paid' ? (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 font-bold text-[10px]">
                            Paid
                          </span>
                        ) : (
                          <span className="capitalize">· {p.status}</span>
                        )}
                        {p.utrNumber && (
                          <span className="font-mono text-[10.5px] text-slate-600 dark:text-slate-300">
                            UTR: {p.utrNumber}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="font-bold text-slate-900 dark:text-white tabular-nums shrink-0">
                      {formatCurrencyINR(p.amount)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <PayoutUpiSheet
          open={upiSheetOpen}
          current={myPayoutUpi}
          verifiedName={resolvedVerifiedName}
          lockStatus={payoutUpiLock}
          onClose={() => setUpiSheetOpen(false)}
          onSave={savePartnerPayoutUpi}
        />
      </div>
    );
  }

  // ---- SUB-PAGE: EDIT YOUR PARTNER LISTING ----
  if (safeSubPage === 'edit_listing') {
    const citiesInDistrict = getCitiesForDistrict(compDistrict);
    return (
      <div className="space-y-4 w-full animate-spring-in pb-24">
        <SubPageHeader
          title="Edit Your Partner Listing"
          subtitle="Public card details shown after admin KYC approval"
        />

        {myCompanionListing && (
          <section className="glass-panel rounded-[22px] p-4 flex flex-wrap items-center justify-between gap-3 w-full">
            <div className="text-xs text-slate-700 dark:text-slate-200">
              Status: <strong className="capitalize">{myCompanionListing.approvalStatus}</strong> ·{' '}
              {myCompanionListing.isAvailable ? 'Accepting bookings' : 'Paused'}
            </div>
            <button
              type="button"
              onClick={() => togglePartnerAvailability(!myCompanionListing.isAvailable)}
              className={`glass-btn min-h-[38px] px-4 rounded-[12px] text-xs font-semibold cursor-pointer ${
                myCompanionListing.isAvailable
                  ? 'bg-emerald-600 text-white'
                  : 'glass-subtle text-slate-700 dark:text-slate-200'
              }`}
            >
              {myCompanionListing.isAvailable ? 'Toggle Unavailable' : 'Toggle Available'}
            </button>
          </section>
        )}

        {myCompanionListing && (
          <form onSubmit={handleQuickRateSave} className="glass-panel rounded-[22px] p-4 flex flex-wrap items-end gap-3 w-full">
            <div className="flex-1 min-w-[180px]">
              <label className="flex items-center gap-1 text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                <IndianRupee className="w-3.5 h-3.5" />
                Quick Rate ({formatCurrencyINR(platformSettings.minHourlyRate)}–{formatCurrencyINR(platformSettings.maxHourlyRate)})
              </label>
              <input
                type="number"
                min={platformSettings.minHourlyRate}
                max={platformSettings.maxHourlyRate}
                value={quickRate}
                onChange={(e) => setQuickRate(e.target.value)}
                className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm tabular-nums"
              />
            </div>
            <button
              type="submit"
              className="glass-btn min-h-[44px] px-5 rounded-[14px] bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
            >
              Update Rate
            </button>
          </form>
        )}

        <form onSubmit={handleSaveCompanion} className="glass-panel rounded-[26px] p-4 sm:p-6 space-y-5 w-full">
          <SelfieCaptureField
            existingUrl={removeCompFacePhoto ? '' : compFacePhoto}
            onChangeDataUrl={(dataUrl) => {
              if (dataUrl) {
                setCompFacePhoto(dataUrl);
                setRemoveCompFacePhoto(false);
              } else {
                setCompFacePhoto('');
                setRemoveCompFacePhoto(true);
              }
            }}
            onPhotoUpdatedToast={() => pushToast('Photo updated', 'success')}
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Display name</label>
              <input
                type="text"
                value={compName}
                onChange={(e) => setCompName(e.target.value)}
                required
                className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
              />
            </div>
            <div>
              <ElasticSlider
                id="partner-hourly-rate"
                label="Hourly rate"
                min={platformSettings.minHourlyRate}
                max={platformSettings.maxHourlyRate}
                step={50}
                value={Number(compRate) || platformSettings.minHourlyRate}
                formatValue={(r) => `${formatCurrencyINR(r)}/hr`}
                onChange={(r) => setCompRate(String(r))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                District (Tamil Nadu) <span className="text-rose-500">*</span>
              </label>
              <select
                value={compDistrict}
                onChange={(e) => {
                  const nextDist = e.target.value;
                  setCompDistrict(nextDist);
                  const nextCities = getCitiesForDistrict(nextDist);
                  if (nextCities.length > 0 && !nextCities.includes(compCity)) {
                    setCompCity(nextCities[0]);
                  }
                }}
                required
                className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
              >
                {TN_DISTRICTS.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                City / Town <span className="text-rose-500">*</span>
              </label>
              <select
                value={citiesInDistrict.includes(compCity) ? compCity : citiesInDistrict[0] || compCity}
                onChange={(e) => setCompCity(e.target.value)}
                required
                className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
              >
                {citiesInDistrict.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
                Area / Locality <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={compArea}
                onChange={(e) => setCompArea(e.target.value)}
                placeholder="e.g. Adyar, RS Puram"
                required
                className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">One-line headline</label>
            <input
              type="text"
              value={compTagline}
              onChange={(e) => setCompTagline(e.target.value)}
              className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Bio</label>
            <textarea
              rows={3}
              value={compBio}
              onChange={(e) => setCompBio(e.target.value)}
              required
              className="glass-input w-full p-3.5 rounded-[14px] text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Languages</label>
              <input type="text" value={compLanguages} onChange={(e) => setCompLanguages(e.target.value)} className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">Interests</label>
              <input type="text" value={compInterests} onChange={(e) => setCompInterests(e.target.value)} className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm" />
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">Activities offered</div>
            <div className="flex flex-wrap gap-2">
              {PLATONIC_ACTIVITIES.map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => toggleItem(compActivities, act, setCompActivities)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                    compActivities.includes(act)
                      ? 'bg-[#6344f5] dark:bg-[#8b74ff] text-white'
                      : 'glass-subtle text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {act}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-300 mb-2">Availability days</div>
            <div className="grid grid-cols-7 gap-1.5">
              {WEEKDAYS.map((day) => (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleItem(compDays, day, setCompDays)}
                  className={`py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                    compDays.includes(day)
                      ? 'bg-[#6344f5] dark:bg-[#8b74ff] text-white'
                      : 'glass-subtle text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {day}
                </button>
              ))}
            </div>
          </div>

          <SubmitMorph
            type="submit"
            status={savingListing ? 'loading' : 'idle'}
            disabled={savingListing}
            idleLabel="Save Partner Listing"
            loadingLabel="Saving listing…"
            successLabel="Listing saved"
            variant="indigo"
          />
        </form>
      </div>
    );
  }

  // ---- SUB-PAGE: PARTNER ONBOARDING & ID VERIFICATION ----
  if (safeSubPage === 'id_verification') {
    const canSubmitForm = kycStatus === 'not_submitted' || kycStatus === 'rejected';
    return (
      <div className="space-y-4 w-full animate-spring-in pb-24">
        <SubPageHeader
          title="ID Verification"
          subtitle="Complete all steps to appear live as a verified partner"
        />

        {/* Status Card */}
        <section className="glass-panel rounded-[22px] p-4 sm:p-5 space-y-2 w-full">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold text-slate-900 dark:text-white">Verification Status</span>
            <span className={`text-xs font-bold ${kycBadgeMap[kycStatus].cls}`}>
              {kycBadgeMap[kycStatus].label}
            </span>
          </div>
          {kycStatus === 'rejected' && (
            <div className="p-3 rounded-[14px] bg-rose-500/12 border border-rose-500/25 text-xs text-rose-700 dark:text-rose-300">
              <strong>Admin reason:</strong>{' '}
              {rejectionReason || 'Verification rejected. Please fix the issue and resubmit below.'}
            </div>
          )}
          {kycStatus === 'pending' && (
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Under review — submitted on {submittedAt ? new Date(submittedAt).toLocaleString() : 'recently'}. Admin is reviewing your selfie video and documents.
            </p>
          )}
          {kycStatus === 'approved' && (
            <p className="text-xs text-emerald-700 dark:text-emerald-300">
              Your partner identity is approved and verified! You can appear in customer listings when Available.
            </p>
          )}
        </section>

        {/* Privacy Notice */}
        <section className="glass-panel rounded-[22px] p-4 text-xs text-slate-600 dark:text-slate-300 leading-relaxed w-full">
          <strong className="text-slate-900 dark:text-white">Privacy Notice:</strong> {PRIVACY_NOTICE_TEXT}
        </section>

        {canSubmitForm && (
          <form onSubmit={handleSubmitKyc} className="space-y-4 w-full">
            {/* Step A: Scroll-gated Terms */}
            <section className="glass-panel rounded-[26px] p-4 sm:p-5 w-full">
              <div className="text-xs font-bold text-[#6344f5] dark:text-[#b4a4ff] mb-2">
                STEP 1 OF 4 · TERMS &amp; CONDITIONS
              </div>
              <TermsGateCard
                compact
                acceptedVersion={termsVersion}
                acceptedAt={termsAcceptedAt}
                onAccept={async (v) => {
                  await recordTermsAcceptance(v);
                }}
              />
            </section>

            {/* Step B: Live Selfie Video (camera only) */}
            <section className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-3 w-full">
              <div className="text-xs font-bold text-[#6344f5] dark:text-[#b4a4ff]">
                STEP 2 OF 4 · LIVE SELFIE VIDEO (CAMERA ONLY)
              </div>
              <SelfieVideoRecorder
                existingUrl={uploadedSelfieUrl || myPartnerKyc?.selfieVideoUrl}
                uploadedAt={uploadedSelfieAt || myPartnerKyc?.selfieVideoUploadedAt}
                livenessCode={myLivenessCode}
                requestingCode={requestingCode}
                codeError={livenessCodeError}
                isAuthenticated={isAuthenticated}
                onRequestCode={async () => {
                  setLivenessCodeError('');
                  setRequestingCode(true);
                  try {
                    const res = await requestLivenessCode();
                    if (!res.ok && res.error) setLivenessCodeError(res.error);
                    return res;
                  } finally {
                    setRequestingCode(false);
                  }
                }}
                onRecorded={(blob, duration) => {
                  setSelfieVideoBlob(blob);
                  setSelfieVideoDuration(duration);
                  if (blob) {
                    setUploadedSelfieUrl('');
                    setUploadedSelfieAt('');
                  }
                }}
                onUploadVideo={async (blob, duration, onProgress) => {
                  const res = await uploadSelfieVideo(blob, duration, onProgress);
                  if (res.ok && res.url) {
                    setUploadedSelfieUrl(res.url);
                    setUploadedSelfieAt(res.uploadedAt || new Date().toISOString());
                    setSelfieVideoDuration(duration);
                    if (myLivenessCode) {
                      setSubmittedCodeMeta({
                        id: myLivenessCode.id,
                        code: myLivenessCode.code,
                        createdAt: myLivenessCode.createdAt,
                        expiresAt: myLivenessCode.expiresAt,
                      });
                    }
                  }
                  return res;
                }}
              />
            </section>

            {/* Step C: ID Proof */}
            <section className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-3 w-full">
              <div className="text-xs font-bold text-[#6344f5] dark:text-[#b4a4ff]">
                STEP 3 OF 4 · GOVERNMENT ID PROOF
              </div>
              <div className="p-3 rounded-[14px] bg-amber-500/12 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200">
                <strong>Important:</strong> Mask the <strong>first 8 digits of your Aadhaar</strong> number before uploading.
              </div>
              <select
                value={kycDocType}
                onChange={(e) => setKycDocType(e.target.value as PartnerKycSubmission['docType'])}
                className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
              >
                <option value="aadhaar">Masked Aadhaar Card</option>
                <option value="driving_license">Driving Licence</option>
                <option value="voter_id">Voter ID</option>
                <option value="passport">Passport</option>
              </select>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handlePickImage(e.target.files?.[0] ?? null, setIdProofFile, 'ID Proof')}
                className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#6344f5]/12 file:text-[#6344f5] dark:file:bg-[#8b74ff]/20 dark:file:text-[#c7bcff]"
              />
              {idProofFile && <p className="text-[11px] text-emerald-700 dark:text-emerald-300">{idProofFile.name}</p>}
            </section>

            {/* Step D: Address Proof & Typed Address */}
            <section className="glass-panel rounded-[26px] p-4 sm:p-5 space-y-3 w-full">
              <div className="text-xs font-bold text-[#6344f5] dark:text-[#b4a4ff]">
                STEP 4 OF 4 · ADDRESS PROOF &amp; FULL ADDRESS
              </div>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => handlePickImage(e.target.files?.[0] ?? null, setAddressProofFile, 'Address Proof')}
                className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-[#6344f5]/12 file:text-[#6344f5] dark:file:bg-[#8b74ff]/20 dark:file:text-[#c7bcff]"
              />
              {addressProofFile && <p className="text-[11px] text-emerald-700 dark:text-emerald-300">{addressProofFile.name}</p>}
              <textarea
                rows={2}
                value={kycAddress}
                onChange={(e) => setKycAddress(e.target.value)}
                placeholder="Door no., street, landmark..."
                required
                className="glass-input w-full p-3 rounded-[14px] text-sm"
              />
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <select
                  value={kycCity}
                  onChange={(e) => setKycCity(e.target.value)}
                  className="glass-input w-full h-11 px-3 rounded-[14px] text-sm"
                >
                  {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input
                  type="text"
                  readOnly
                  value={getDistrictForCity(kycCity)}
                  className="glass-input w-full h-11 px-3 rounded-[14px] text-sm opacity-80"
                />
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={kycPincode}
                  onChange={(e) => setKycPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="6-digit Pincode"
                  required
                  className="glass-input w-full h-11 px-3 rounded-[14px] text-sm tabular-nums"
                />
              </div>
            </section>

            {kycError && (
              <p role="alert" className="text-xs font-semibold text-rose-600 dark:text-rose-400 px-1">
                {kycError}
              </p>
            )}

            {submittingKyc && (
              <div className="space-y-1.5 p-3 rounded-[16px] glass-subtle border border-[#7C5CFF]/25">
                <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-100 tabular-nums">
                  <span>Encrypting &amp; uploading verification documents...</span>
                  <span>{kycUploadProgress}%</span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-900/10 dark:bg-white/10 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#7C5CFF] to-[#FF4FA3] transition-[width] duration-150"
                    style={{ width: `${Math.max(5, kycUploadProgress)}%` }}
                  />
                </div>
              </div>
            )}

            <SubmitMorph
              type="submit"
              status={submittingKyc ? 'loading' : 'idle'}
              disabled={submittingKyc}
              idleLabel={
                kycStatus === 'rejected'
                  ? 'Resubmit Verification'
                  : 'Submit Partner Verification'
              }
              loadingLabel={`Uploading privately (${kycUploadProgress}%)…`}
              successLabel="Submitted for review"
            />
          </form>
        )}
      </div>
    );
  }

  // ---- SUB-PAGE: TERMS & CONDITIONS ----
  if (safeSubPage === 'terms') {
    return (
      <div className="space-y-4 w-full animate-spring-in pb-24">
        <SubPageHeader
          title="Terms & Conditions"
          subtitle="Scroll to the bottom to unlock acceptance"
        />
        <section className="glass-panel rounded-[26px] p-4 sm:p-6 space-y-5 w-full">
          <TermsGateCard
            acceptedVersion={termsVersion}
            acceptedAt={termsAcceptedAt}
            onAccept={async (v) => {
              await recordTermsAcceptance(v);
            }}
          />
          <div className="pt-3 border-t border-slate-900/10 dark:border-white/10 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            <strong className="text-slate-900 dark:text-white">Privacy Notice:</strong> {PRIVACY_NOTICE_TEXT}
          </div>
        </section>
      </div>
    );
  }

  // ---- SUB-PAGE: EMERGENCY CONTACT ----
  return (
    <div className="space-y-4 w-full animate-spring-in pb-24">
      <SubPageHeader
        title="Emergency Contact"
        subtitle="Used when you trigger Hold-to-Send SOS"
      />
      <form onSubmit={handleSaveSafety} className="glass-panel rounded-[26px] p-4 sm:p-6 space-y-4 w-full">
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
            Your mobile number (shared with Admin on SOS)
          </label>
          <input
            type="tel"
            value={myPhone}
            onChange={(e) => setMyPhone(e.target.value)}
            placeholder="+91 98765 43210"
            className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
            Emergency contact name
          </label>
          <input
            type="text"
            value={contactName}
            onChange={(e) => setContactName(e.target.value)}
            placeholder="Parent, sibling, or trusted friend"
            className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
            Emergency contact phone (WhatsApp / SMS)
          </label>
          <input
            type="tel"
            value={contactPhone}
            onChange={(e) => setContactPhone(e.target.value)}
            placeholder="+91 98765 43210"
            className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200 mb-1">
            Your payout UPI ID (optional)
          </label>
          <input
            type="text"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            placeholder="name@okaxis"
            className="glass-input w-full h-11 px-3.5 rounded-[14px] text-sm"
          />
        </div>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <button
            type="submit"
            className="glass-btn min-h-[44px] px-6 rounded-[14px] bg-[#6344f5] dark:bg-[#8b74ff] text-white text-xs font-semibold cursor-pointer"
          >
            Save Safety Details
          </button>
          <button
            type="button"
            onClick={onOpenSos}
            className="sos-glass-btn min-h-[44px] px-5 rounded-full text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldAlert className="w-4 h-4" />
            Open SOS Center
          </button>
        </div>
      </form>
    </div>
  );
}

function StatTile({
  label,
  value,
  tone = 'text-white',
  icon,
  variant = 'indigo',
  delta,
}: {
  label: string;
  value: string;
  tone?: string;
  icon?: React.ReactNode;
  variant?: 'pink' | 'indigo' | 'red';
  delta?: string;
}) {
  const capsuleClass =
    variant === 'pink'
      ? 'stat-capsule-pink-orange'
      : variant === 'red'
        ? 'stat-capsule-red-orange'
        : 'stat-capsule-indigo-blue';

  return (
    <div className={`relative overflow-hidden rounded-[26px] ${capsuleClass} p-3.5 sm:p-4 text-white`}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 text-[11px] font-bold text-white/85 min-w-0">
          {icon}
          <span className="truncate">{label}</span>
        </div>
        {delta && (
          <span className="px-2 py-0.5 rounded-full bg-white/22 border border-white/35 text-[10px] font-extrabold text-white whitespace-nowrap shrink-0 tabular-nums">
            {delta}
          </span>
        )}
      </div>
      <div className={`font-dot-num text-2xl sm:text-[1.75rem] font-bold leading-tight mt-1.5 ${tone}`}>
        {value}
      </div>
    </div>
  );
}
