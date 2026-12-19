import { useCallback, useEffect, useRef, useState } from "react";
import {
  normalizeHeading,
  saveCoarseHomeAnchor,
  shortestAngleDelta,
  type UserLocationState,
} from "../components/views/map/map-utils";
import { useAppStore } from "../store/useAppStore";

interface IOSDeviceOrientationEvent extends DeviceOrientationEvent {
  webkitCompassHeading?: number;
  webkitCompassAccuracy?: number;
}

interface DeviceOrientationEventWithPermission {
  requestPermission?: () => Promise<"granted" | "denied">;
}

const getScreenOrientationAngle = (): number => {
  if (typeof window === "undefined") return 0;
  const angle = window.screen?.orientation?.angle;
  if (typeof angle === "number" && Number.isFinite(angle)) return angle;
  const legacy = (window as unknown as { orientation?: number }).orientation;
  return typeof legacy === "number" && Number.isFinite(legacy) ? legacy : 0;
};

const extractCompassHeading = (event: IOSDeviceOrientationEvent): number | null => {
  if (
    typeof event.webkitCompassHeading === "number" &&
    Number.isFinite(event.webkitCompassHeading) &&
    event.webkitCompassHeading >= 0
  ) {
    // Ignore uncalibrated negative accuracy readings if present
    if (
      typeof event.webkitCompassAccuracy === "number" &&
      event.webkitCompassAccuracy < 0
    ) {
      return null;
    }
    return normalizeHeading(event.webkitCompassHeading);
  }

  if (typeof event.alpha === "number" && Number.isFinite(event.alpha)) {
    const isAbsolute = event.type === "deviceorientationabsolute" || event.absolute === true;
    if (!isAbsolute) return null;
    const screenAngle = getScreenOrientationAngle();
    return normalizeHeading(360 - event.alpha + screenAngle);
  }

  return null;
};

export interface UseUserLocationResult {
  userLocation: UserLocationState | null;
  isLocating: boolean;
  geoError: string | null;
  dismissGeoError: () => void;
  startTracking: (onFirstFix?: (loc: UserLocationState) => void) => void;
  stopTracking: () => void;
}

export interface UseUserLocationOptions {
  isActive?: boolean;
}

export const useUserLocation = (options?: UseUserLocationOptions): UseUserLocationResult => {
  const isActive = options?.isActive ?? true;
  const userLocation = useAppStore((s) => s.userLocation);
  const setUserLocation = useAppStore((s) => s.setUserLocation);
  const [isLocating, setIsLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const wantsTrackingRef = useRef(false);
  const compassActiveRef = useRef(false);
  const compassPermissionGrantedRef = useRef(false);
  const smoothedHeadingRef = useRef<number | null>(null);
  const headingSourceRef = useRef<"compass" | "gps" | null>(null);
  const lastCompassAtRef = useRef<number>(0);
  const lastHeadingEmitAtRef = useRef<number>(0);
  const pendingFirstFixRef = useRef<((loc: UserLocationState) => void) | null>(null);
  const usedLowAccuracyFallbackRef = useRef(false);

  const detachCompass = useCallback(() => {
    if (!compassActiveRef.current || typeof window === "undefined") return;
    compassActiveRef.current = false;
    window.removeEventListener(
      "deviceorientationabsolute",
      handleOrientationRef.current as EventListener,
      true,
    );
    window.removeEventListener(
      "deviceorientation",
      handleOrientationRef.current as EventListener,
      true,
    );
  }, []);

  const handleOrientation = useCallback((rawEvent: Event) => {
    const rawHeading = extractCompassHeading(rawEvent as IOSDeviceOrientationEvent);
    if (rawHeading === null) return;

    const now = Date.now();
    lastCompassAtRef.current = now;

    const prev = smoothedHeadingRef.current;
    const next =
      prev === null
        ? rawHeading
        : normalizeHeading(prev + shortestAngleDelta(prev, rawHeading) * 0.28) ?? rawHeading;

    const deltaFromPrev = prev === null ? 999 : Math.abs(shortestAngleDelta(prev, next));
    smoothedHeadingRef.current = next;
    headingSourceRef.current = "compass";

    // Throttle React state updates to ~20fps while ignoring sub-degree micro-jitter
    if (now - lastHeadingEmitAtRef.current < 48 && deltaFromPrev < 3) return;
    if (deltaFromPrev < 0.8 && now - lastHeadingEmitAtRef.current < 250) return;
    lastHeadingEmitAtRef.current = now;

    setUserLocation((current) => {
      if (!current) return current;
      return {
        ...current,
        heading: next,
        headingSource: "compass",
      };
    });
  }, [setUserLocation]);

  const handleOrientationRef = useRef(handleOrientation);
  handleOrientationRef.current = handleOrientation;

  const attachCompass = useCallback((allowPermissionPrompt = true) => {
    if (compassActiveRef.current || typeof window === "undefined") return;
    if (!("DeviceOrientationEvent" in window)) return;

    const startListening = () => {
      if (compassActiveRef.current) return;
      compassActiveRef.current = true;
      window.addEventListener(
        "deviceorientationabsolute",
        handleOrientationRef.current as EventListener,
        true,
      );
      window.addEventListener(
        "deviceorientation",
        handleOrientationRef.current as EventListener,
        true,
      );
    };

    const ctor = window.DeviceOrientationEvent as unknown as DeviceOrientationEventWithPermission;
    if (typeof ctor?.requestPermission === "function") {
      if (compassPermissionGrantedRef.current) {
        startListening();
        return;
      }
      if (!allowPermissionPrompt) {
        return;
      }
      void ctor
        .requestPermission()
        .then((res) => {
          if (res === "granted") {
            compassPermissionGrantedRef.current = true;
            startListening();
          }
        })
        .catch(() => {
          // User declined or browser rejected compass permission; GPS still works cleanly
        });
    } else {
      compassPermissionGrantedRef.current = true;
      startListening();
    }
  }, []);

  const clearWatch = useCallback(() => {
    if (
      watchIdRef.current !== null &&
      typeof navigator !== "undefined" &&
      "geolocation" in navigator
    ) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const stopTracking = useCallback(() => {
    wantsTrackingRef.current = false;
    clearWatch();
    detachCompass();
    pendingFirstFixRef.current = null;
    smoothedHeadingRef.current = null;
    headingSourceRef.current = null;
    lastCompassAtRef.current = 0;
    usedLowAccuracyFallbackRef.current = false;
    setIsLocating(false);
    setGeoError(null);
    setUserLocation(null);
  }, [clearWatch, detachCompass, setUserLocation]);

  const startWatch = useCallback(
    (highAccuracy: boolean) => {
      clearWatch();
      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        setIsLocating(false);
        setGeoError("Location access is unavailable on this browser.");
        return;
      }

      watchIdRef.current = navigator.geolocation.watchPosition(
        (pos) => {
          const { latitude, longitude, accuracy, heading: gpsHeading, speed } = pos.coords;
          const cleanAccuracy =
            typeof accuracy === "number" && Number.isFinite(accuracy) && accuracy > 0
              ? accuracy
              : null;

          // Prefer active compass heading; fall back to GPS movement heading if compass is silent
          const compassIsFresh = Date.now() - lastCompassAtRef.current < 4000;
          let resolvedHeading = smoothedHeadingRef.current;
          let resolvedSource = headingSourceRef.current;

          if (!compassIsFresh) {
            const normalizedGpsHeading = normalizeHeading(gpsHeading);
            const isMoving = typeof speed !== "number" || !Number.isFinite(speed) || speed >= 0.4;
            if (normalizedGpsHeading !== null && isMoving) {
              resolvedHeading = normalizedGpsHeading;
              resolvedSource = "gps";
              smoothedHeadingRef.current = normalizedGpsHeading;
              headingSourceRef.current = "gps";
            }
          }

          const nextLoc: UserLocationState = {
            lat: latitude,
            lng: longitude,
            accuracy: cleanAccuracy,
            heading: resolvedHeading,
            headingSource: resolvedSource,
          };

          saveCoarseHomeAnchor({ lat: latitude, lng: longitude });
          setUserLocation(nextLoc);
          setIsLocating(false);
          setGeoError(null);

          if (pendingFirstFixRef.current) {
            const cb = pendingFirstFixRef.current;
            pendingFirstFixRef.current = null;
            cb(nextLoc);
          }
        },
        (err) => {
          // If high-accuracy GPS times out or fails on desktop, retry once with standard accuracy
          if (
            highAccuracy &&
            !usedLowAccuracyFallbackRef.current &&
            err.code !== err.PERMISSION_DENIED
          ) {
            usedLowAccuracyFallbackRef.current = true;
            startWatch(false);
            return;
          }

          clearWatch();
          setIsLocating(false);
          pendingFirstFixRef.current = null;

          if (err.code === err.PERMISSION_DENIED) {
            wantsTrackingRef.current = false;
            detachCompass();
            const msg = (err.message || "").toLowerCase();
            if (msg.includes("permissions policy") || msg.includes("feature policy")) {
              setGeoError(
                "Location is blocked in this embedded preview. Open the app in its own browser tab to use Near me.",
              );
            } else {
              setGeoError(
                "Location permission denied. Enable location access to find nearby spots.",
              );
            }
          } else {
            setGeoError("Unable to determine your location right now.");
          }
        },
        {
          enableHighAccuracy: highAccuracy,
          timeout: highAccuracy ? 10000 : 12000,
          maximumAge: 10000,
        },
      );
    },
    [clearWatch, detachCompass, setUserLocation],
  );

  const startTracking = useCallback(
    (onFirstFix?: (loc: UserLocationState) => void) => {
      setGeoError(null);
      wantsTrackingRef.current = true;
      // Must request iOS compass permission synchronously inside the user tap gesture
      attachCompass(true);

      if (watchIdRef.current !== null && userLocation) {
        onFirstFix?.(userLocation);
        return;
      }

      if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
        setGeoError("Location access is unavailable on this browser.");
        return;
      }

      usedLowAccuracyFallbackRef.current = false;
      pendingFirstFixRef.current = onFirstFix || null;
      setIsLocating(true);
      startWatch(true);
    },
    [attachCompass, startWatch, userLocation],
  );

  // Pause hardware GPS & 60Hz compass listeners when navigating away from /map or backgrounding the browser tab,
  // preserving the last known userLocation in store and seamlessly resuming on return.
  useEffect(() => {
    const syncHardwareSensors = () => {
      const isDocVisible =
        typeof document === "undefined" || document.visibilityState === "visible";
      if (!isActive || !isDocVisible) {
        clearWatch();
        detachCompass();
        setIsLocating(false);
        return;
      }
      if (wantsTrackingRef.current) {
        attachCompass(false);
        if (watchIdRef.current === null) {
          startWatch(!usedLowAccuracyFallbackRef.current);
        }
      }
    };

    syncHardwareSensors();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", syncHardwareSensors);
      return () => {
        document.removeEventListener("visibilitychange", syncHardwareSensors);
      };
    }
    return undefined;
  }, [attachCompass, clearWatch, detachCompass, isActive, startWatch]);

  useEffect(() => {
    return () => {
      clearWatch();
      detachCompass();
    };
  }, [clearWatch, detachCompass]);

  return {
    userLocation,
    isLocating,
    geoError,
    dismissGeoError: useCallback(() => setGeoError(null), []),
    startTracking,
    stopTracking,
  };
};
