import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BackHeader } from '../components/AppHeader';
import { Icon } from '../components/Icon';
import { MicButton } from '../components/MicButton';
import { images } from '../data/mock';
import { useSpeech } from '../hooks/useSpeech';
import { compressImage, grabSquareFrame } from '../photo/compress';
import { setDraftPhoto } from '../photo/draft';

const FLASH_MODES = ['flash_auto', 'flash_on', 'flash_off'] as const;
const GUIDE = 'सामान की साफ़ फ़ोटो लीजिए। अच्छी रोशनी रखें और पूरा सामान दिखना चाहिए।';

type CameraState = 'starting' | 'live' | 'unavailable';

/** Rear camera by default; asks for a large frame, the compressor scales it down. */
async function openCamera(facing: 'environment' | 'user'): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('no camera API');
  return navigator.mediaDevices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: facing }, width: { ideal: 1920 }, height: { ideal: 1440 } },
  });
}

export default function Camera() {
  const navigate = useNavigate();
  const { speak, speaking } = useSpeech();
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);

  const [listening, setListening] = useState(false);
  const [flash, setFlash] = useState(0);
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [camera, setCamera] = useState<CameraState>('starting');
  const [grid, setGrid] = useState(false);
  const [shutter, setShutter] = useState(false);
  const [busy, setBusy] = useState(false);
  const [photoError, setPhotoError] = useState(false);

  // Live viewfinder. If the camera can't be opened (denied, no device, insecure origin) the
  // shutter falls back to the phone's own camera app through <input capture>.
  useEffect(() => {
    let cancelled = false;
    setCamera('starting');
    openCamera(facing)
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop());
        stream.current = s;
        if (video.current) video.current.srcObject = s;
        setCamera('live');
      })
      .catch(() => !cancelled && setCamera('unavailable'));
    return () => {
      cancelled = true;
      stream.current?.getTracks().forEach((t) => t.stop());
      stream.current = null;
    };
  }, [facing]);

  // Torch where the browser supports it (Android Chrome); elsewhere the toggle is cosmetic.
  useEffect(() => {
    const track = stream.current?.getVideoTracks()[0];
    if (!track || camera !== 'live') return;
    const caps = (track.getCapabilities?.() ?? {}) as { torch?: boolean };
    if (!caps.torch) return;
    track.applyConstraints({ advanced: [{ torch: FLASH_MODES[flash] === 'flash_on' } as MediaTrackConstraintSet] }).catch(() => {});
  }, [flash, camera]);

  /** Compress to ≤ 1 MB, start photo analysis in the background, and move on to speaking. */
  const acceptPhoto = async (source: Blob | HTMLCanvasElement) => {
    setBusy(true);
    setPhotoError(false);
    try {
      setDraftPhoto(await compressImage(source));
      navigate('/speak');
    } catch {
      setPhotoError(true); // e.g. a HEIC file this browser can't decode
    } finally {
      setBusy(false);
    }
  };

  const takeSnapshot = () => {
    if (busy) return;
    const v = video.current;
    if (camera !== 'live' || !v || !v.videoWidth) {
      cameraInput.current?.click();
      return;
    }
    setShutter(true);
    navigator.vibrate?.(60);
    window.setTimeout(() => setShutter(false), 150);
    acceptPhoto(grabSquareFrame(v));
  };

  const onFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // picking the same file again still fires onChange
    if (file) acceptPhoto(file);
  };

  return (
    <>
      <BackHeader title="Active Listening" speakText={GUIDE} />
      <main className="flex-1 flex flex-col relative w-full px-margin pt-20 pb-safe bg-surface">
        <div className="flex flex-col w-full pb-8 select-none">
          {/* Audio Guidance Header Banner */}
          <section className="w-full bg-secondary text-on-secondary rounded-xl p-space-sm shadow-md mb-space-sm transition-all duration-300">
            <div className="flex items-center justify-between gap-space-xs">
              <div className="flex items-center gap-space-xs min-w-0">
                <div className="w-10 h-10 rounded-full bg-secondary-container/30 flex items-center justify-center shrink-0 text-secondary-fixed">
                  <Icon name="campaign" className="text-[24px]" />
                </div>
                <div className="flex flex-col min-w-0">
                  <p className="font-label-vernacular-primary text-body-lg text-on-secondary truncate">सामान की साफ़ फ़ोटो लीजिए</p>
                  <span className="font-label-english-secondary text-label-english-secondary text-secondary-fixed">
                    Take a clear photo of your item
                  </span>
                </div>
              </div>
              <button
                className={`h-12 px-space-sm rounded-lg font-headline-sm text-caption shadow-sm flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform ${
                  speaking ? 'bg-primary-container text-on-primary' : 'bg-surface-container-lowest text-secondary'
                }`}
                onClick={() => speak(GUIDE)}
                type="button"
              >
                <Icon name="volume_up" fill className="text-[20px] text-primary" />
                <span>सुनिए</span>
              </button>
            </div>
          </section>

          {/* Helpful Tips Pill */}
          <div className="w-full flex justify-center mb-space-sm">
            <div className="bg-surface-container-high text-on-surface-variant px-space-sm py-1.5 rounded-full flex items-center gap-2 shadow-sm">
              <Icon name="wb_sunny" fill className="text-[18px] text-primary-container" />
              <span className="font-caption text-caption font-semibold">अच्छी रोशनी रखें • सामान पूरा दिखना चाहिए</span>
            </div>
          </div>

          {/* Camera Viewfinder */}
          <div className="relative w-full aspect-square rounded-2xl overflow-hidden bg-inverse-surface shadow-xl flex items-center justify-center">
            <video
              ref={video}
              autoPlay
              muted
              playsInline
              aria-label="कैमरा"
              data-testid="viewfinder"
              className={`w-full h-full object-cover transition-transform duration-150 ${camera === 'live' ? '' : 'hidden'}`}
              style={{ transform: `${facing === 'user' ? 'scaleX(-1)' : ''} ${shutter ? 'scale(0.96)' : ''}` }}
            />
            {camera !== 'live' && (
              <img alt="Hand-embroidered Kantha Bag Preview" className="w-full h-full object-cover" src={images.kanthaBag} />
            )}
            {(camera === 'unavailable' || photoError) && (
              <div role="alert" className="absolute bottom-16 inset-x-6 z-10 bg-inverse-surface/85 text-surface rounded-xl px-3 py-2 text-center backdrop-blur-md shadow">
                {photoError ? (
                  <>
                    <p className="font-caption text-caption font-bold">यह फ़ोटो नहीं खुली, दूसरी फ़ोटो चुनें</p>
                    <p className="font-label-english-secondary text-[11px] opacity-80">Couldn't open that photo, try another</p>
                  </>
                ) : (
                  <>
                    <p className="font-caption text-caption font-bold">कैमरा नहीं खुला — बटन दबाकर फ़ोटो लें या गैलरी से चुनें</p>
                    <p className="font-label-english-secondary text-[11px] opacity-80">Camera unavailable: tap the shutter or pick from Gallery</p>
                  </>
                )}
              </div>
            )}
            {busy && (
              <div role="status" className="absolute inset-0 z-20 bg-inverse-surface/60 flex flex-col items-center justify-center gap-2 text-surface">
                <Icon name="progress_activity" className="text-[40px] animate-spin" />
                <span className="font-caption text-caption font-bold">फ़ोटो तैयार हो रही है...</span>
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-inverse-surface/60 via-transparent to-inverse-surface/40 pointer-events-none" />

            {/* Rule-of-thirds grid */}
            {grid && (
              <div className="absolute inset-0 grid grid-cols-3 grid-rows-3 pointer-events-none">
                {Array.from({ length: 9 }, (_, i) => (
                  <div key={i} className="border border-surface/25" />
                ))}
              </div>
            )}

            {/* Guidance Reticle */}
            <div className="absolute inset-6 pointer-events-none flex flex-col justify-between">
              <div className="w-full flex justify-between items-start">
                <div className="w-10 h-10 border-t-4 border-l-4 border-primary-container rounded-tl-xl shadow-sm" />
                <div className="px-3 py-1 bg-inverse-surface/75 backdrop-blur-md rounded-full text-surface text-label-english-secondary flex items-center gap-1.5 shadow">
                  <span className="w-2.5 h-2.5 rounded-full bg-tertiary-container animate-pulse" />
                  <span>1.0x फ़ोकस</span>
                </div>
                <div className="w-10 h-10 border-t-4 border-r-4 border-primary-container rounded-tr-xl shadow-sm" />
              </div>
              <div className="self-center flex flex-col items-center justify-center">
                <div className={`relative w-28 h-28 flex items-center justify-center transition-all duration-300 ${grid ? 'scale-110' : ''}`}>
                  <div
                    className="absolute inset-0 rounded-full border-2 border-dashed border-primary-container/80 animate-spin"
                    style={{ animationDuration: '18s' }}
                  />
                  <div className="w-20 h-20 rounded-full bg-primary-container/10 flex items-center justify-center backdrop-blur-[1px]">
                    <Icon name="filter_center_focus" className="text-primary-container text-[32px] opacity-90" />
                  </div>
                </div>
                <div className="mt-2 bg-inverse-surface/80 text-surface text-caption px-3 py-1 rounded-full backdrop-blur-md shadow">
                  बैग को बीच में रखें
                </div>
              </div>
              <div className="w-full flex justify-between items-end">
                <div className="w-10 h-10 border-b-4 border-l-4 border-primary-container rounded-bl-xl shadow-sm" />
                <div className="w-10 h-10 border-b-4 border-r-4 border-primary-container rounded-br-xl shadow-sm" />
              </div>
            </div>

            {/* Floating Controls */}
            <div className="absolute top-3 right-3 flex items-center gap-2">
              <button
                aria-label="Toggle Grid"
                aria-pressed={grid}
                className="w-11 h-11 rounded-full bg-inverse-surface/70 backdrop-blur-md text-surface flex items-center justify-center active:scale-90 transition-transform shadow-md"
                onClick={() => setGrid((g) => !g)}
                type="button"
              >
                <Icon name="grid_4x4" className="text-[22px]" />
              </button>
              <button
                aria-label="Toggle Flash"
                className="w-11 h-11 rounded-full bg-inverse-surface/70 backdrop-blur-md text-surface flex items-center justify-center active:scale-90 transition-transform shadow-md"
                onClick={() => setFlash((f) => (f + 1) % FLASH_MODES.length)}
                type="button"
              >
                <Icon name={FLASH_MODES[flash]} className="text-[22px]" />
              </button>
            </div>

            {/* Shutter flash */}
            <div
              className={`absolute inset-0 bg-surface pointer-events-none transition-opacity duration-150 ${shutter ? 'opacity-90' : 'opacity-0'}`}
            />
          </div>

          {/* Camera Actions Dock */}
          <div className="w-full mt-space-md flex items-center justify-around px-2">
            <div className="flex flex-col items-center gap-1">
              <button
                aria-label="गैलरी से चुनें"
                className="w-16 h-16 rounded-2xl bg-surface-container-high text-secondary flex items-center justify-center shadow-md active:scale-95 active:bg-surface-container-highest transition-all"
                onClick={() => fileInput.current?.click()}
                type="button"
              >
                <Icon name="photo_library" className="text-[32px]" />
              </button>
              <input ref={fileInput} type="file" accept="image/*" className="hidden" onChange={onFilePick} data-testid="gallery-input" />
              <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" onChange={onFilePick} />
              <span className="font-headline-sm text-caption text-on-surface text-center">गैलरी</span>
              <span className="font-label-english-secondary text-label-english-secondary text-outline -mt-1">Gallery</span>
            </div>

            <div className="flex flex-col items-center">
              <button
                aria-label="फ़ोटो लें"
                className="w-[88px] h-[88px] rounded-full bg-primary-container p-1.5 shadow-[0_10px_24px_rgba(242,153,74,0.45)] active:scale-90 transition-all flex items-center justify-center"
                onClick={takeSnapshot}
                type="button"
              >
                <div className="w-full h-full rounded-full bg-surface-container-lowest flex items-center justify-center shadow-inner">
                  <div className="w-[62px] h-[62px] rounded-full bg-primary-container flex items-center justify-center text-on-primary shadow">
                    <Icon name="photo_camera" fill className="text-[36px]" />
                  </div>
                </div>
              </button>
              <span className="font-label-vernacular-primary text-caption text-on-surface mt-2 font-bold">फ़ोटो खींचें</span>
            </div>

            <div className="flex flex-col items-center gap-1">
              <button
                aria-label="कैमरा पलटें"
                className="w-16 h-16 rounded-2xl bg-surface-container-high text-secondary flex items-center justify-center shadow-md active:scale-95 active:bg-surface-container-highest transition-all"
                onClick={() => setFacing((f) => (f === 'environment' ? 'user' : 'environment'))}
                type="button"
              >
                <Icon name="flip_camera_ios" className="text-[32px]" />
              </button>
              <span className="font-headline-sm text-caption text-on-surface text-center">पलटें</span>
              <span className="font-label-english-secondary text-label-english-secondary text-outline -mt-1">Flip</span>
            </div>
          </div>

          {/* Voice-triggered Mic */}
          <div className="w-full mt-space-lg flex flex-col items-center justify-center">
            <div className="bg-primary text-on-primary px-space-md py-1.5 rounded-full shadow-md flex items-center gap-2 mb-3 animate-bounce">
              <Icon name="record_voice_over" className="text-[18px]" />
              <span className="font-label-vernacular-primary text-caption font-bold tracking-wide">बोलिए: "फ़ोटो लो"</span>
              <span className="font-label-english-secondary text-label-english-secondary opacity-90">/ "Photo lo"</span>
            </div>
            <MicButton
              listening={listening}
              onPress={() => setListening((l) => !l)}
              ariaLabel="बोलकर फ़ोटो खींचें"
              pingClassName="w-[124px] h-[124px] bg-primary-container/25 opacity-75"
            />
            <div className="mt-3 text-center" role="status">
              <p className="font-label-vernacular-primary text-body-lg text-primary font-bold">
                {listening ? "सुन रहा हूँ... कहिए 'फ़ोटो लो'" : 'बोलकर फ़ोटो खींचें'}
              </p>
              <p className="font-label-english-secondary text-caption text-outline">Mic is listening for your voice</p>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
