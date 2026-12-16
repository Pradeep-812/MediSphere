const ApiError = require('./ApiError');

/* Offline geocoding for Indian cities. Deliberately dependency-free and
 * honest: city-level accuracy only, GPS coordinates preferred when the
 * client can share them. An external geocoder can replace lookupCity later
 * without touching callers. */
const OFFLINE_CITY_COORDS = {
  chennai: [13.0827, 80.2707],
  coimbatore: [11.0168, 76.9558],
  madurai: [9.9252, 78.1198],
  tiruchirappalli: [10.7905, 78.7047],
  trichy: [10.7905, 78.7047],
  salem: [11.6643, 78.146],
  tirunelveli: [8.7139, 77.7567],
  erode: [11.341, 77.7172],
  vellore: [12.9165, 79.1325],
  thanjavur: [10.787, 79.1378],
  pondicherry: [11.9416, 79.8083],
  puducherry: [11.9416, 79.8083],
  bangalore: [12.9716, 77.5946],
  bengaluru: [12.9716, 77.5946],
  mysuru: [12.2958, 76.6394],
  hubli: [15.3647, 75.124],
  hyderabad: [17.385, 78.4867],
  warangal: [17.9689, 79.5941],
  visakhapatnam: [17.6868, 83.2185],
  vijayawada: [16.5062, 80.648],
  guntur: [16.3067, 80.4365],
  kochi: [9.9312, 76.2672],
  cochin: [9.9312, 76.2672],
  thiruvananthapuram: [8.5241, 76.9366],
  trivandrum: [8.5241, 76.9366],
  kozhikode: [11.2588, 75.7804],
  thrissur: [10.5276, 76.2144],
  mumbai: [19.076, 72.8777],
  pune: [18.5204, 73.8567],
  nagpur: [21.1458, 79.0882],
  nashik: [19.9975, 73.7898],
  delhi: [28.7041, 77.1025],
  'new delhi': [28.6139, 77.209],
  gurugram: [28.4595, 77.0266],
  noida: [28.5355, 77.391],
  ahmedabad: [23.0225, 72.5714],
  surat: [21.1702, 72.8311],
  vadodara: [22.3072, 73.1812],
  jaipur: [26.9124, 75.7873],
  lucknow: [26.8467, 80.9462],
  kanpur: [26.4499, 80.3319],
  bhopal: [23.2599, 77.4126],
  indore: [22.7196, 75.8577],
  patna: [25.5941, 85.1376],
  kolkata: [22.5726, 88.3639],
  howrah: [22.5958, 88.2636],
  guwahati: [26.1445, 91.7362],
  bhubaneswar: [20.2961, 85.8245],
  ranchi: [23.3441, 85.3096],
  chandigarh: [30.7333, 76.7794],
  amritsar: [31.634, 74.8723],
  ludhiana: [30.901, 75.8573],
  dehradun: [30.3165, 78.0322],
  shimla: [31.1048, 77.1734],
  jodhpur: [26.2389, 73.0243],
  varanasi: [25.3176, 82.9739],
  agra: [27.1767, 78.0081],
  prayagraj: [25.4358, 81.8463],
};

function lookupCity(name) {
  if (!name) return null;
  const key = String(name).trim().toLowerCase();
  const coords = OFFLINE_CITY_COORDS[key];
  return coords ? { latitude: coords[0], longitude: coords[1] } : null;
}

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.asin(Math.sqrt(a));
}

function resolvePoint({ lat, lng, city } = {}) {
  const latNum = lat === undefined || lat === null || lat === '' ? null : Number(lat);
  const lngNum = lng === undefined || lng === null || lng === '' ? null : Number(lng);

  if (latNum !== null && lngNum !== null) {
    if (!Number.isFinite(latNum) || !Number.isFinite(lngNum) || Math.abs(latNum) > 90 || Math.abs(lngNum) > 180) {
      throw ApiError.badRequest('INVALID_COORDS', 'lat must be within ±90 and lng within ±180');
    }
    return { latitude: latNum, longitude: lngNum, source: 'gps' };
  }

  const cityPoint = lookupCity(city);
  if (cityPoint) {
    return { ...cityPoint, source: 'city' };
  }

  throw ApiError.badRequest(
    'MISSING_COORDS',
    'Share device location (lat & lng) or pass a supported city name for offline geocoding'
  );
}

function supportedCities() {
  return Object.keys(OFFLINE_CITY_COORDS).sort();
}

module.exports = { lookupCity, haversineKm, resolvePoint, supportedCities };
