import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useOutbox } from '../offline/sync';
import { Icon } from './Icon';

interface OfflineBannerProps {
  /**
   * draft – indigo bar used on the capture/preview screens
   * shop  – neutral bar on My Shop
   */
  variant?: 'draft' | 'shop';
  className?: string;
}

/**
 * "Net aate hi bhej denge": shown while the phone is offline or while queued listings are waiting
 * to upload (they are sent automatically on reconnect). Hidden when online with nothing waiting.
 */
export function OfflineBanner({ variant = 'draft', className = '' }: OfflineBannerProps) {
  const online = useOnlineStatus();
  const waiting = useOutbox().filter((i) => i.state === 'pending' || i.state === 'sending').length;
  if (online && waiting === 0) return null;

  const sending = online && waiting > 0;
  const hi = sending
    ? `भेज रहे हैं… • ${waiting} सामान`
    : waiting > 0
      ? `Net aate hi bhej denge • ${waiting} सामान सुरक्षित है`
      : 'Net aate hi bhej denge • आप ऑफ़लाइन हैं';
  const en = sending
    ? `Uploading ${waiting} saved item${waiting > 1 ? 's' : ''}`
    : waiting > 0
      ? `Saved on this phone • uploads automatically when online`
      : 'You are offline • keep going, we will send it when the net is back';

  const tone = variant === 'shop' ? 'bg-surface-container-high text-on-surface' : 'bg-secondary-fixed text-on-secondary-fixed';
  return (
    <div role="status" aria-live="polite" data-testid="offline-banner" className={`w-full ${tone} px-space-sm py-space-sm rounded-xl flex items-center justify-between gap-2 shadow-sm ${className}`}>
      <div className="flex items-center gap-space-xs min-w-0">
        <Icon name={sending ? 'cloud_upload' : 'wifi_off'} fill className={`text-[22px] shrink-0 ${sending ? 'text-tertiary animate-pulse' : 'text-secondary'}`} />
        <div className="flex flex-col min-w-0">
          <span className="font-caption text-caption font-bold leading-tight">{hi}</span>
          <span className="font-label-english-secondary text-label-english-secondary leading-tight">{en}</span>
        </div>
      </div>
      <Icon name="cloud_sync" fill className="text-[20px] text-secondary shrink-0" />
    </div>
  );
}
