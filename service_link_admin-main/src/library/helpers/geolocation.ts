/** Returns "lat,lng" from browser geolocation, or null if unavailable. */
export type GeolocationResult = {
  location: string | null;
  error?: string;
};

export type LatLng = { lat: number; lng: number };

/** Parse site location or client coords as "lat,lng" or "lat;lng". */
export function parseLatLng(value?: string | null): LatLng | null {
  if (!value || typeof value !== 'string') return null;
  const parts = value.trim().split(/[,;]/).map((p) => parseFloat(p.trim()));
  if (parts.length < 2 || parts.some((n) => Number.isNaN(n))) return null;
  return { lat: parts[0], lng: parts[1] };
}

/** Haversine distance in metres between two WGS84 points. */
export function distanceMetres(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistanceMetres(metres: number | null | undefined): string {
  if (metres == null || !Number.isFinite(metres)) return '—';
  if (metres < 1000) return `${Math.round(metres)} m`;
  return `${(metres / 1000).toFixed(1)} km`;
}

export function getStaffLocationDetailed(): Promise<GeolocationResult> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ location: null, error: 'GPS is not supported on this device.' });
      return;
    }
    // Browsers block geolocation on insecure origins (except localhost).
    if (typeof window !== 'undefined' && !window.isSecureContext) {
      resolve({
        location: null,
        error:
          'GPS needs a secure connection (HTTPS). Open the app via https://, not http:// on the phone.',
      });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          location: `${pos.coords.latitude},${pos.coords.longitude}`,
        }),
      (err) => {
        let error = 'Could not get GPS location.';
        if (err?.code === 1) {
          error =
            'Location permission denied. In phone Settings, allow Location for Safari/Chrome, then try Capture again.';
        } else if (err?.code === 2) {
          error = 'Location unavailable. Turn on Location Services / GPS and try again.';
        } else if (err?.code === 3) {
          error = 'GPS timed out. Move outdoors or near a window and try again.';
        }
        resolve({ location: null, error });
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  });
}

/** Returns "lat,lng" from browser geolocation, or null if unavailable. */
export function getStaffLocation(): Promise<string | null> {
  return getStaffLocationDetailed().then((r) => r.location);
}
