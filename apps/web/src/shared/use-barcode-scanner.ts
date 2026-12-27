import { useEffect, useRef } from 'react';

export type BarcodeScannerOptions = {
  onScan: (barcode: string) => void;
  enabled?: boolean;
  /** Max time in milliseconds between keystrokes to consider it a barcode gun input */
  maxDelayMs?: number;
  /** Minimum length of barcode to accept */
  minLength?: number;
  /** Whether to prevent default Enter behavior when barcode is recognized */
  preventDefault?: boolean;
};

/**
 * Listens for hardware barcode & QR code scanners operating in Keyboard Wedge mode.
 * Scanners transmit characters in rapid bursts (< 45ms per key) terminating in Enter.
 */
export function useBarcodeScanner({
  onScan,
  enabled = true,
  maxDelayMs = 50,
  minLength = 2,
  preventDefault = true,
}: BarcodeScannerOptions) {
  const onScanRef = useRef(onScan);
  onScanRef.current = onScan;

  const bufferRef = useRef<string>('');
  const lastTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled) return;

    function handleKeyDown(e: KeyboardEvent) {
      const now = Date.now();
      const elapsed = now - lastTimeRef.current;
      lastTimeRef.current = now;

      // Handle Enter (end of barcode transmission)
      if (e.key === 'Enter') {
        const barcode = bufferRef.current.trim();
        bufferRef.current = '';

        if (barcode.length >= minLength) {
          if (preventDefault) {
            e.preventDefault();
            e.stopPropagation();
          }
          onScanRef.current(barcode);
        }
        return;
      }

      // Ignore modifiers or non-printable keys
      if (e.key.length !== 1 || e.ctrlKey || e.altKey || e.metaKey) {
        return;
      }

      // If too much time has elapsed since last key, reset buffer (it was human typing or previous burst)
      if (elapsed > maxDelayMs && bufferRef.current.length > 0) {
        bufferRef.current = '';
      }

      bufferRef.current += e.key;
    }

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [enabled, maxDelayMs, minLength, preventDefault]);
}
