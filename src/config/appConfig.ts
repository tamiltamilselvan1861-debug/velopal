import firebaseAppletConfig from '../../firebase-applet-config.json';

function isValidRecaptchaSiteKey(value: string | undefined): boolean {
  const key = (value || '').trim();
  if (!key || key.length < 20) return false;
  if (/^(your_|my_|replace_|todo_)/i.test(key)) return false;
  if (/(placeholder|example|dummy|changeme)/i.test(key)) return false;
  return /^[A-Za-z0-9_-]{20,}$/.test(key);
}

const rawRecaptchaSiteKey = (import.meta.env.VITE_RECAPTCHA_SITE_KEY as string | undefined)?.trim();

// Phone / OTP sign-in is optional and hidden unless explicitly enabled here.
export const ENABLE_PHONE_LOGIN = false;

export const APP_CONFIG = {
  brandName: 'VeloPal',
  version: 'v1.0.0',
  changelog: 'Production hardening, cancellation & refunds, monitoring, self-check suite, and full liquid glass restyle.',
  tagline: 'Friendly, strictly platonic companionship for adults (18+) across Tamil Nadu.',
  termsVersion: '2026-12-v2',
  auth: {
    enablePhoneLogin: ENABLE_PHONE_LOGIN,
  },
  upi: {
    id: (import.meta.env.VITE_UPI_ID as string | undefined) || 'velopal.demo@upi',
    payeeName: 'VeloPal',
    currency: 'INR',
  },
  // Optional free EmailJS fallback for SOS alerts (configure via .env or replace placeholders).
  // Cloud Function email sending requires the Firebase Blaze plan.
  emailJs: {
    enabled: false,
    serviceId: (import.meta.env.VITE_EMAILJS_SERVICE_ID as string | undefined) || 'YOUR_EMAILJS_SERVICE_ID',
    templateId: (import.meta.env.VITE_EMAILJS_TEMPLATE_ID as string | undefined) || 'YOUR_EMAILJS_TEMPLATE_ID',
    publicKey: (import.meta.env.VITE_EMAILJS_PUBLIC_KEY as string | undefined) || 'YOUR_EMAILJS_PUBLIC_KEY',
    adminEmail: (import.meta.env.VITE_ADMIN_EMAIL as string | undefined) || 'tamiltamilselvan301@gmail.com',
  },
  // Firebase App Check & reCAPTCHA v3 (replace placeholder with your Google reCAPTCHA v3 site key).
  appCheck: {
    enabled: isValidRecaptchaSiteKey(rawRecaptchaSiteKey),
    siteKey: isValidRecaptchaSiteKey(rawRecaptchaSiteKey)
      ? rawRecaptchaSiteKey!
      : 'YOUR_RECAPTCHA_V3_SITE_KEY',
    debugToken: (import.meta.env.VITE_APP_CHECK_DEBUG_TOKEN as string | undefined) || '',
  },
  rateLimits: {
    maxBookingsPerHour: 10,
    maxPaymentAttemptsPerBooking: 5,
    maxSosPerHour: 3,
    newAccountCooldownMinutes: 10,
    failureCooldownSeconds: 30,
    maxFailuresBeforeCooldown: 3,
    pageSize: 20,
    thumbnailMaxBytes: 8 * 1024,
    thumbnailSizePx: 120,
  },
  cancellationPolicy: {
    freeCancelHoursBefore: 24,
    partialRefundPercent: 50,
    fullRefundPercent: 100,
    afterStartRefundPercent: 0,
  },
  fileLimits: {
    maxImageBytes: 5 * 1024 * 1024, // 5 MB
    maxVideoBytes: 30 * 1024 * 1024, // 30 MB
    minSelfieVideoSec: 8,
    maxSelfieVideoSec: 10,
    livenessCodeExpiryMinutes: 10,
  },
  platformCommissionRate: 0.15,
  minWithdrawalAmount: 100,
  defaultRateLimits: {
    minHourlyRate: 300,
    maxHourlyRate: 5000,
  },
  // Single source of truth for admin verification — NEVER render this email in the UI.
  adminEmail: (import.meta.env.VITE_ADMIN_EMAIL as string | undefined) || 'tamiltamilselvan301@gmail.com',
  activePaymentProvider: 'upi_manual' as 'upi_manual' | 'razorpay',
  firebase: {
    projectId: firebaseAppletConfig.projectId || 'YOUR_FIREBASE_PROJECT_ID',
    appId: firebaseAppletConfig.appId || 'YOUR_FIREBASE_APP_ID',
    apiKey: firebaseAppletConfig.apiKey || 'YOUR_FIREBASE_API_KEY',
    authDomain: firebaseAppletConfig.authDomain || 'YOUR_PROJECT.firebaseapp.com',
    firestoreDatabaseId: firebaseAppletConfig.firestoreDatabaseId || '(default)',
    storageBucket: firebaseAppletConfig.storageBucket || 'YOUR_PROJECT.firebasestorage.app',
    messagingSenderId: firebaseAppletConfig.messagingSenderId || 'YOUR_SENDER_ID',
  },
};

export interface TamilNaduLocation {
  city: string;
  district: string;
}

/**
 * All 38 official Tamil Nadu districts (Pondicherry / Puducherry union territory towns excluded).
 */
export const TAMIL_NADU_LOCATIONS: TamilNaduLocation[] = [
  { city: 'Chennai', district: 'Chennai' },
  { city: 'Villupuram', district: 'Villupuram' },
  { city: 'Coimbatore', district: 'Coimbatore' },
  { city: 'Madurai', district: 'Madurai' },
  { city: 'Trichy', district: 'Tiruchirappalli' },
  { city: 'Salem', district: 'Salem' },
  { city: 'Tirunelveli', district: 'Tirunelveli' },
  { city: 'Erode', district: 'Erode' },
  { city: 'Vellore', district: 'Vellore' },
  { city: 'Thanjavur', district: 'Thanjavur' },
  { city: 'Cuddalore', district: 'Cuddalore' },
  { city: 'Kanchipuram', district: 'Kanchipuram' },
  { city: 'Tiruppur', district: 'Tiruppur' },
  { city: 'Dindigul', district: 'Dindigul' },
  { city: 'Kanyakumari', district: 'Kanniyakumari' },
  { city: 'Ariyalur', district: 'Ariyalur' },
  { city: 'Chengalpattu', district: 'Chengalpattu' },
  { city: 'Dharmapuri', district: 'Dharmapuri' },
  { city: 'Kallakurichi', district: 'Kallakurichi' },
  { city: 'Karur', district: 'Karur' },
  { city: 'Krishnagiri', district: 'Krishnagiri' },
  { city: 'Mayiladuthurai', district: 'Mayiladuthurai' },
  { city: 'Nagapattinam', district: 'Nagapattinam' },
  { city: 'Namakkal', district: 'Namakkal' },
  { city: 'Ooty', district: 'Nilgiris' },
  { city: 'Perambalur', district: 'Perambalur' },
  { city: 'Pudukkottai', district: 'Pudukkottai' },
  { city: 'Ramanathapuram', district: 'Ramanathapuram' },
  { city: 'Ranipet', district: 'Ranipet' },
  { city: 'Sivaganga', district: 'Sivaganga' },
  { city: 'Tenkasi', district: 'Tenkasi' },
  { city: 'Theni', district: 'Theni' },
  { city: 'Thoothukudi', district: 'Thoothukudi' },
  { city: 'Tirupathur', district: 'Tirupathur' },
  { city: 'Tiruvallur', district: 'Tiruvallur' },
  { city: 'Tiruvannamalai', district: 'Tiruvannamalai' },
  { city: 'Tiruvarur', district: 'Tiruvarur' },
  { city: 'Virudhunagar', district: 'Virudhunagar' },
];

export const TN_CITIES_BY_DISTRICT: Record<string, string[]> = {
  Ariyalur: ['Ariyalur', 'Jayankondam', 'Sendurai'],
  Chengalpattu: ['Chengalpattu', 'Tambaram', 'Mahabalipuram', 'Pallavaram'],
  Chennai: ['Chennai'],
  Coimbatore: ['Coimbatore', 'Pollachi', 'Mettupalayam'],
  Cuddalore: ['Cuddalore', 'Chidambaram', 'Neyveli', 'Vriddhachalam'],
  Dharmapuri: ['Dharmapuri', 'Harur', 'Palacode'],
  Dindigul: ['Dindigul', 'Kodaikanal', 'Palani'],
  Erode: ['Erode', 'Gobichettipalayam', 'Bhavani', 'Sathyamangalam'],
  Kallakurichi: ['Kallakurichi', 'Ulundurpet', 'Tirukoilur'],
  Kanchipuram: ['Kanchipuram', 'Sriperumbudur', 'Walajabad'],
  Kanniyakumari: ['Kanyakumari', 'Nagercoil', 'Marthandam'],
  Karur: ['Karur', 'Kulithalai', 'Aravakurichi'],
  Krishnagiri: ['Krishnagiri', 'Hosur', 'Denkanikottai'],
  Madurai: ['Madurai', 'Melur', 'Thirumangalam'],
  Mayiladuthurai: ['Mayiladuthurai', 'Sirkazhi', 'Tranquebar'],
  Nagapattinam: ['Nagapattinam', 'Velankanni', 'Vedaranyam'],
  Namakkal: ['Namakkal', 'Tiruchengode', 'Rasipuram'],
  Nilgiris: ['Ooty', 'Coonoor', 'Kotagiri', 'Gudalur'],
  Perambalur: ['Perambalur', 'Veppanthattai'],
  Pudukkottai: ['Pudukkottai', 'Aranthangi', 'Alangudi'],
  Ramanathapuram: ['Ramanathapuram', 'Rameswaram', 'Paramakudi'],
  Ranipet: ['Ranipet', 'Arcot', 'Walajah'],
  Salem: ['Salem', 'Mettur', 'Attur', 'Yercaud'],
  Sivaganga: ['Sivaganga', 'Karaikudi', 'Devakottai'],
  Tenkasi: ['Tenkasi', 'Sankarankovil', 'Courtallam'],
  Thanjavur: ['Thanjavur', 'Kumbakonam', 'Pattukkottai'],
  Theni: ['Theni', 'Bodinayakanur', 'Periyakulam'],
  Thoothukudi: ['Thoothukudi', 'Tiruchendur', 'Kovilpatti'],
  Tiruchirappalli: ['Trichy', 'Srirangam', 'Manapparai', 'Musiri'],
  Tirunelveli: ['Tirunelveli', 'Palayamkottai', 'Ambasamudram'],
  Tirupathur: ['Tirupathur', 'Ambur', 'Vaniyambadi', 'Yelagiri'],
  Tiruppur: ['Tiruppur', 'Avinashi', 'Udumalaipettai'],
  Tiruvallur: ['Tiruvallur', 'Avadi', 'Poonamallee', 'Tiruttani'],
  Tiruvannamalai: ['Tiruvannamalai', 'Arni', 'Polur', 'Cheyyar'],
  Tiruvarur: ['Tiruvarur', 'Mannargudi', 'Nannilam'],
  Vellore: ['Vellore', 'Katpadi', 'Gudiyatham'],
  Villupuram: ['Villupuram', 'Tindivanam', 'Gingee'],
  Virudhunagar: ['Virudhunagar', 'Sivakasi', 'Rajapalayam', 'Aruppukkottai'],
};

export const TN_DISTRICTS: string[] = Object.keys(TN_CITIES_BY_DISTRICT).sort();

export function getCitiesForDistrict(district: string): string[] {
  return TN_CITIES_BY_DISTRICT[district] || (district ? [district] : []);
}

export const CITIES = TAMIL_NADU_LOCATIONS.map((loc) => loc.city);

export function getDistrictForCity(city: string): string {
  const direct = TAMIL_NADU_LOCATIONS.find((l) => l.city === city)?.district;
  if (direct) return direct;
  for (const [dist, cities] of Object.entries(TN_CITIES_BY_DISTRICT)) {
    if (cities.includes(city)) return dist;
  }
  return city;
}

export const PLATONIC_ACTIVITIES = [
  'Coffee & Chat',
  'City Walk',
  'Movie Company',
  'Event Plus-One',
  'Language Practice',
  'Travel Buddy',
  'Gallery & Museum',
  'Bookstore & Study',
] as const;

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as const;

export interface VerifiedPublicVenue {
  id: string;
  name: string;
  city: string;
  district: string;
  area: string;
  category: 'cafe' | 'park' | 'mall' | 'promenade' | 'library';
  hours: string;
  lat: number;
  lng: number;
}

export const CITY_CENTER_COORDS: Record<string, [number, number]> = {
  Chennai: [13.0604, 80.2496],
  Villupuram: [11.9401, 79.4861],
  Coimbatore: [11.0168, 76.9558],
  Madurai: [9.9252, 78.1198],
  Trichy: [10.7905, 78.7047],
  Salem: [11.6643, 78.146],
  Tirunelveli: [8.7139, 77.7567],
  Erode: [11.341, 77.7172],
  Vellore: [12.9165, 79.1325],
  Thanjavur: [10.787, 79.1378],
  Cuddalore: [11.748, 79.7714],
  Kanchipuram: [12.8342, 79.7036],
  Tiruppur: [11.1085, 77.3411],
  Dindigul: [10.3624, 77.9695],
  Kanyakumari: [8.0883, 77.5385],
  Ariyalur: [11.14, 79.0786],
  Chengalpattu: [12.6921, 79.9756],
  Dharmapuri: [12.1211, 78.1582],
  Kallakurichi: [11.7384, 78.9639],
  Karur: [10.9601, 78.0766],
  Krishnagiri: [12.5186, 78.2137],
  Mayiladuthurai: [11.1018, 79.6526],
  Nagapattinam: [10.7672, 79.8449],
  Namakkal: [11.2189, 78.1677],
  Ooty: [11.4102, 76.695],
  Perambalur: [11.2342, 78.8807],
  Pudukkottai: [10.3797, 78.8208],
  Ramanathapuram: [9.3639, 78.8395],
  Ranipet: [12.9275, 79.319],
  Sivaganga: [9.8433, 78.4809],
  Tenkasi: [8.9591, 77.3161],
  Theni: [10.0104, 77.4768],
  Thoothukudi: [8.7642, 78.1348],
  Tirupathur: [12.495, 78.5678],
  Tiruvallur: [13.1438, 79.9089],
  Tiruvannamalai: [12.2253, 79.0747],
  Tiruvarur: [10.7661, 79.6344],
  Virudhunagar: [9.568, 77.9624],
};

export const VERIFIED_PUBLIC_VENUES: VerifiedPublicVenue[] = [
  // Chennai
  {
    id: 'chn_amethyst',
    name: 'Amethyst Café, Royapettah',
    city: 'Chennai',
    district: 'Chennai',
    area: 'Royapettah',
    category: 'cafe',
    hours: '10:00 AM – 10:30 PM',
    lat: 13.0548,
    lng: 80.2588,
  },
  {
    id: 'chn_besant',
    name: 'Besant Nagar Beach Promenade',
    city: 'Chennai',
    district: 'Chennai',
    area: 'Besant Nagar',
    category: 'promenade',
    hours: '6:00 AM – 9:30 PM',
    lat: 13.0002,
    lng: 80.2722,
  },
  {
    id: 'chn_higginbothams',
    name: 'Higginbothams, Anna Salai',
    city: 'Chennai',
    district: 'Chennai',
    area: 'Anna Salai',
    category: 'library',
    hours: '9:30 AM – 8:30 PM',
    lat: 13.0672,
    lng: 80.2643,
  },
  {
    id: 'chn_express',
    name: 'Express Avenue Mall Atrium',
    city: 'Chennai',
    district: 'Chennai',
    area: 'Royapettah',
    category: 'mall',
    hours: '10:00 AM – 10:00 PM',
    lat: 13.0588,
    lng: 80.2641,
  },
  {
    id: 'chn_semmozhi',
    name: 'Semmozhi Poonga Park',
    city: 'Chennai',
    district: 'Chennai',
    area: 'Cathedral Road',
    category: 'park',
    hours: '6:30 AM – 7:30 PM',
    lat: 13.0521,
    lng: 80.2512,
  },
  // Villupuram
  {
    id: 'vlp_junction',
    name: 'Villupuram Railway Junction Café',
    city: 'Villupuram',
    district: 'Villupuram',
    area: 'Junction Plaza',
    category: 'cafe',
    hours: '7:00 AM – 10:00 PM',
    lat: 11.9389,
    lng: 79.4936,
  },
  {
    id: 'vlp_park',
    name: 'Nehruji Road Municipal Park',
    city: 'Villupuram',
    district: 'Villupuram',
    area: 'Nehruji Road',
    category: 'park',
    hours: '6:00 AM – 8:00 PM',
    lat: 11.9425,
    lng: 79.4832,
  },
  // Coimbatore
  {
    id: 'cbe_brookefields',
    name: 'Brookefields Mall Food Court',
    city: 'Coimbatore',
    district: 'Coimbatore',
    area: 'RS Puram East',
    category: 'mall',
    hours: '10:00 AM – 10:00 PM',
    lat: 11.0086,
    lng: 76.9597,
  },
  {
    id: 'cbe_racecourse',
    name: 'Race Course Walking Track',
    city: 'Coimbatore',
    district: 'Coimbatore',
    area: 'Race Course',
    category: 'promenade',
    hours: '5:30 AM – 9:30 PM',
    lat: 11.0028,
    lng: 76.9746,
  },
  {
    id: 'cbe_vanavarayar',
    name: 'Vanavarayar Café, RS Puram',
    city: 'Coimbatore',
    district: 'Coimbatore',
    area: 'RS Puram',
    category: 'cafe',
    hours: '9:00 AM – 9:00 PM',
    lat: 11.0094,
    lng: 76.9498,
  },
  // Madurai
  {
    id: 'mdu_ecopark',
    name: 'Eco Park, KK Nagar',
    city: 'Madurai',
    district: 'Madurai',
    area: 'KK Nagar',
    category: 'park',
    hours: '6:00 AM – 8:30 PM',
    lat: 9.9369,
    lng: 78.1462,
  },
  {
    id: 'mdu_vishaal',
    name: 'Vishaal de Mall Café',
    city: 'Madurai',
    district: 'Madurai',
    area: 'Chinna Chokkikulam',
    category: 'mall',
    hours: '10:00 AM – 10:00 PM',
    lat: 9.9378,
    lng: 78.1331,
  },
  {
    id: 'mdu_corridor',
    name: 'Meenakshi Amman Public Corridor',
    city: 'Madurai',
    district: 'Madurai',
    area: 'Madurai Main',
    category: 'promenade',
    hours: '6:00 AM – 9:30 PM',
    lat: 9.9195,
    lng: 78.1193,
  },
  // Trichy
  {
    id: 'try_teppakulam',
    name: 'Teppakulam Promenade',
    city: 'Trichy',
    district: 'Tiruchirappalli',
    area: 'Teppakulam',
    category: 'promenade',
    hours: '6:00 AM – 9:00 PM',
    lat: 10.8278,
    lng: 78.6956,
  },
  {
    id: 'try_femina',
    name: 'Cantonment Plaza Café',
    city: 'Trichy',
    district: 'Tiruchirappalli',
    area: 'Cantonment',
    category: 'cafe',
    hours: '8:30 AM – 9:30 PM',
    lat: 10.7995,
    lng: 78.6852,
  },
  // Salem
  {
    id: 'slm_reliance',
    name: 'Reliance Mall, Five Roads',
    city: 'Salem',
    district: 'Salem',
    area: 'Five Roads',
    category: 'mall',
    hours: '10:00 AM – 9:30 PM',
    lat: 11.6761,
    lng: 78.1337,
  },
  {
    id: 'slm_park',
    name: 'Anna Park Walking Loop',
    city: 'Salem',
    district: 'Salem',
    area: 'Hasthampatti',
    category: 'park',
    hours: '6:00 AM – 8:00 PM',
    lat: 11.671,
    lng: 78.1558,
  },
  // Vellore
  {
    id: 'vlr_fortpark',
    name: 'Vellore Fort Public Park',
    city: 'Vellore',
    district: 'Vellore',
    area: 'Fort Gate',
    category: 'park',
    hours: '6:00 AM – 8:00 PM',
    lat: 12.9209,
    lng: 79.1303,
  },
  // Erode
  {
    id: 'erd_voc',
    name: 'VOC Park Entrance',
    city: 'Erode',
    district: 'Erode',
    area: 'VOC Park',
    category: 'park',
    hours: '6:00 AM – 8:30 PM',
    lat: 11.3414,
    lng: 77.7219,
  },
  // Tirunelveli
  {
    id: 'tnv_science',
    name: 'District Science Centre Plaza',
    city: 'Tirunelveli',
    district: 'Tirunelveli',
    area: 'Kokkirakulam',
    category: 'library',
    hours: '10:00 AM – 6:30 PM',
    lat: 8.7232,
    lng: 77.7165,
  },
  // Thanjavur
  {
    id: 'tjv_garden',
    name: 'Brihadeeswarar Garden Lawn',
    city: 'Thanjavur',
    district: 'Thanjavur',
    area: 'Big Temple Road',
    category: 'park',
    hours: '6:00 AM – 8:00 PM',
    lat: 10.7828,
    lng: 79.1318,
  },
  // Cuddalore
  {
    id: 'cdl_silverbeach',
    name: 'Silver Beach Promenade',
    city: 'Cuddalore',
    district: 'Cuddalore',
    area: 'Devanampattinam',
    category: 'promenade',
    hours: '6:00 AM – 8:30 PM',
    lat: 11.7375,
    lng: 79.7867,
  },
];

export function getVenuesForCity(city: string): VerifiedPublicVenue[] {
  const matches = VERIFIED_PUBLIC_VENUES.filter(
    (v) => v.city.toLowerCase() === city.toLowerCase()
  );
  if (matches.length > 0) return matches;
  const center = CITY_CENTER_COORDS[city] || [13.0604, 80.2496];
  const dist = getDistrictForCity(city);
  return [
    {
      id: `${city.toLowerCase()}_cafe`,
      name: `${city} Town Square Café`,
      city,
      district: dist,
      area: `${city} Central`,
      category: 'cafe',
      hours: '8:30 AM – 9:30 PM',
      lat: center[0] + 0.004,
      lng: center[1] - 0.004,
    },
    {
      id: `${city.toLowerCase()}_park`,
      name: `${city} Municipal Public Park`,
      city,
      district: dist,
      area: `${city} Central`,
      category: 'park',
      hours: '6:00 AM – 8:00 PM',
      lat: center[0] - 0.004,
      lng: center[1] + 0.005,
    },
  ];
}

export function findVenueByName(place: string, city?: string): VerifiedPublicVenue | undefined {
  const normalized = place.trim().toLowerCase();
  const pool = city ? getVenuesForCity(city) : VERIFIED_PUBLIC_VENUES;
  const exact = pool.find(
    (v) =>
      v.name.toLowerCase() === normalized ||
      normalized.includes(v.name.toLowerCase()) ||
      v.name.toLowerCase().includes(normalized)
  );
  if (exact) return exact;
  return pool[0];
}

export const PUBLIC_VENUE_SUGGESTIONS: Record<string, string[]> = {
  Chennai: ['Amethyst Café, Royapettah', 'Besant Nagar Beach Promenade', 'Higginbothams, Anna Salai', 'Express Avenue Mall Atrium'],
  Villupuram: ['Villupuram Railway Junction Café', 'Gingee Fort Entrance Plaza', 'City Central Bakery, Nehruji Rd'],
  Coimbatore: ['Brookefields Mall Food Court', 'Race Course Walking Track', 'Vanavarayar Café, RS Puram'],
  Madurai: ['Meenakshi Amman Public Corridor', 'Eco Park, KK Nagar', 'Vishaal de Mall Café'],
  Trichy: ['Chatram Bus Stand Plaza', 'Rockfort Main Entrance', 'Teppakulam Promenade'],
  Salem: ['Yercaud Lake Park Gate', 'Reliance Mall, Five Roads', 'Botanical Garden Entrance'],
  Tirunelveli: ['Nellaiappar Temple Square', 'District Science Centre', 'Palayamkottai Café Hub'],
  Erode: ['VOC Park Entrance', 'Perundurai Road Mall Plaza', 'Thindal Park Gate'],
  Vellore: ['Vellore Fort Public Park', 'Katpadi Main Café Street', 'Sripuram Public Plaza'],
  Thanjavur: ['Brihadeeswarar Garden Lawn', 'Saraswathi Mahal Library', 'Medical College Rd Café'],
  Cuddalore: ['Silver Beach Promenade', 'Manjakuppam Town Hall Square', 'Cuddalore Bus Stand Plaza'],
  Kanchipuram: ['Kanchi Silk Bazaar Square', 'Ekambareswarar Garden Plaza'],
  Tiruppur: ['Avinashi Road Mall Food Court', 'Andipalayam Lake Walk'],
  Dindigul: ['Dindigul Fort Gate', 'Kodaikanal Lake Promenade'],
  Kanyakumari: ['Vivekananda Memorial Jetty', 'Sunrise View Promenade'],
};

export const FULL_TERMS_SECTIONS = [
  {
    heading: '1. Adults Only (18+)',
    body: 'VeloPal is strictly restricted to adults aged 18 years or older. By using the platform or applying as a partner, you confirm that you are at least 18 years old and that all identity documents submitted belong truthfully to you.',
  },
  {
    heading: '2. Strictly Platonic Services Only',
    body: 'Every outing booked on VeloPal must be 100% friendly and strictly platonic — such as coffee chats, city walks, movie company, language practice, event plus-ones, museum visits, and travel companionship. Romantic, intimate, escort, or sexual services of any kind are strictly prohibited.',
  },
  {
    heading: '3. Public Meeting Places Only',
    body: 'All meetings must begin and remain in named public venues (cafés, malls, parks, galleries, bookstores, promenades, or public transit hubs). Requesting private homes, hotel rooms, bedrooms, or secluded addresses is a direct violation.',
  },
  {
    heading: '4. Platform Commission (15% / 85% Split)',
    body: 'VeloPal retains a 15% platform and safety fee on every confirmed booking. Partners earn 85% of the booking total, credited to their wallet once an administrator confirms the customer’s UPI payment.',
  },
  {
    heading: '5. No Off-Platform Payments',
    body: 'All payments must go through the official VeloPal UPI checkout using the admin-configured UPI ID. Asking customers to pay cash or transfer money directly off-platform, or sharing phone numbers before acceptance to bypass VeloPal, is prohibited.',
  },
  {
    heading: '6. Zero-Tolerance Harassment Policy',
    body: 'Abuse, intimidation, stalking, unwanted physical contact, hate speech, or suggestive messages are not tolerated. In-app chat automatically masks phone numbers and filters prohibited terms. Any credible report triggers immediate safety review.',
  },
  {
    heading: '7. Identity Verification & Privacy',
    body: 'Partners must complete live selfie video verification, submit masked government ID proof (mask the first 8 digits of Aadhaar), and provide address proof before appearing publicly. Verification files are stored in private Firebase Storage paths readable only by the owner and the verified administrator.',
  },
  {
    heading: '8. Live Tracking & Safety Rules',
    body: 'For confirmed bookings, live location sharing is opt-in, opens 30 minutes before the scheduled start, and stops automatically when you finish or 30 minutes after the end time. Read-only live trip links shared with friends expire after the meetup ends.',
  },
  {
    heading: '9. Violations & Account Suspension',
    body: 'Violation of any rule above may result in immediate removal of your listing, cancellation of active bookings, withholding of disputed payouts, permanent account suspension, and referral to law enforcement where legally required.',
  },
  {
    heading: '10. Cancellation & Refunds Policy',
    body: 'Free cancellation (100% refund) is available up to 24 hours before the scheduled meet start time. Cancellations within 24 hours receive a 50% refund. After the meet starts, no refund applies unless an administrator approves a verified safety case. Partner cancellations always qualify for a 100% full refund. Filing a problem report freezes partner payout until an administrator resolves the dispute.',
  },
];

export const PRIVACY_NOTICE_TEXT =
  'Your selfie video, masked government ID proof, and address proof are encrypted and stored in private verification storage accessible only by you and the authorized VeloPal safety administrator. Documents are never shown publicly or shared with customers, are used solely to verify your identity and safety eligibility, and are deleted 30 days after verification review. Please mask the first 8 digits of your Aadhaar number before uploading.';

export const SETUP_INSTRUCTIONS = [
  {
    title: '1. Admin Access (Single Verified Google Account)',
    detail: 'Only the designated verified Google administrator account can access the Admin Panel, Payment UPI ID settings, Partner Verification Queue, live SOS alerts, Refunds, Error Logs, Self-check, and admin Firestore/Storage operations.',
  },
  {
    title: '2. Enable Auth Providers',
    detail: 'Google Sign-In is active. In Firebase Console → Authentication → Sign-in method, enable Email/Password if you want email signup and login.',
  },
  {
    title: '3. Enable Firebase App Check (reCAPTCHA v3)',
    detail: 'Create a reCAPTCHA v3 site key in Google Cloud / reCAPTCHA Admin, paste it into VITE_RECAPTCHA_SITE_KEY (or APP_CONFIG.appCheck.siteKey), then register your web app in Firebase Console → App Check → Apps → reCAPTCHA v3 and enforce after testing.',
  },
  {
    title: '4. Enable Storage & Deploy storage.rules',
    detail: 'Open Firebase Console → Storage, create the default bucket, and paste the rules from storage.rules into Firebase Console → Storage → Rules so private_kyc and private_payments folders stay private.',
  },
  {
    title: '5. Configure Live Payment UPI ID',
    detail: 'Sign in as admin and open Admin Panel → Settings → Payment UPI ID. Every update logs the old/new value with a timestamp and immediately updates customer checkout.',
  },
  {
    title: '6. Deploy firestore.rules & Composite Indexes',
    detail: 'Deploy firestore.rules from the repo root to enforce strict owner/admin access, immutable sensitive fields, duplicate UTR blocking, wallet protection, refunds, error_logs, and sos_alerts rules. Create the listed composite indexes in Firebase Console → Firestore → Indexes.',
  },
  {
    title: '7. Usage Alerts & Budget Alerts',
    detail: 'Open Google Cloud Console → Billing → Budgets & alerts to create monthly cost alerts (50%, 80%, 100%). In Firebase Console → Usage and billing, monitor daily Firestore reads/writes alongside the Admin Health card.',
  },
  {
    title: '8. Free EmailJS Fallback for SOS',
    detail: 'For zero-cost email alerts on the Spark plan, create a free EmailJS account and configure VITE_EMAILJS_* env vars or update APP_CONFIG.emailJs in src/config/appConfig.ts.',
  },
  {
    title: '9. Camera & Microphone inside Embedded Iframes',
    detail: 'If embedding VeloPal inside an iframe, add allow="camera; microphone" to the <iframe> tag and serve over HTTPS. Users can also open verification in a full browser tab.',
  },
];
