import { useEffect } from 'react';
import { swatch } from '../data/colours';
import { speakText } from '../hooks/useSpeech';
import type { PhotoConflict } from '../photo/extract';
import { Icon } from './Icon';

interface Props {
  conflict: PhotoConflict;
  /** "1/2" when there is more than one question */
  step?: string;
  photoUrl?: string;
  ttsLang: string;
  onChoose: (choice: 'spoken' | 'photo') => void;
}

/**
 * Bottom sheet that asks "आपने लाल बोला, फ़ोटो में नीला दिख रहा है। कौन सा सही है?" aloud and
 * offers two big answers: what the seller said, and what the photo shows.
 */
export function ConflictSheet({ conflict, step, photoUrl, ttsLang, onChoose }: Props) {
  useEffect(() => {
    speakText(conflict.question, ttsLang);
    return () => window.speechSynthesis?.cancel();
  }, [conflict.question, ttsLang]);

  const isColour = conflict.field === 'colour';
  const spokenSwatch = isColour ? swatch(conflict.spoken.value) : null;
  const photoSwatch = isColour ? swatch(conflict.photo.value) : null;

  const choose = (c: 'spoken' | 'photo') => {
    window.speechSynthesis?.cancel();
    onChoose(c);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-inverse-surface/50 backdrop-blur-[2px]">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="conflict-question"
        data-testid="conflict-sheet"
        data-field={conflict.field}
        className="w-full max-w-app bg-surface-container-lowest rounded-t-2xl px-margin pt-space-md pb-safe shadow-[0_-8px_32px_rgba(45,58,140,0.18)] flex flex-col gap-space-sm"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-primary">
            <Icon name="help" fill className="text-[24px]" />
            <span className="font-caption text-caption font-bold uppercase tracking-wider">
              एक सवाल • Quick check{step ? ` ${step}` : ''}
            </span>
          </div>
          <button
            aria-label="सवाल फिर सुनिए"
            className="h-11 px-3 rounded-lg bg-secondary text-on-secondary flex items-center gap-1.5 active:scale-95 transition-transform"
            type="button"
            onClick={() => speakText(conflict.question, ttsLang)}
          >
            <Icon name="volume_up" fill className="text-[20px]" />
            <span className="font-caption text-caption font-bold">सुनिए</span>
          </button>
        </div>

        <p id="conflict-question" className="font-headline-sm text-headline-sm text-on-surface leading-snug">
          {conflict.question}
        </p>

        <div className="grid grid-cols-2 gap-space-sm pb-space-sm">
          <button
            data-testid="choose-spoken"
            className="min-h-[148px] rounded-xl bg-surface-container-high border-2 border-transparent active:border-primary active:scale-[0.97] transition-all flex flex-col items-center justify-center gap-2 p-space-sm shadow-sm"
            type="button"
            onClick={() => choose('spoken')}
          >
            <div
              className="w-16 h-16 rounded-full flex items-center justify-center shadow-inner border border-outline-variant"
              style={spokenSwatch ? { background: spokenSwatch } : undefined}
            >
              {!spokenSwatch && <Icon name="record_voice_over" className="text-[32px] text-primary" />}
            </div>
            <span className="font-headline-sm text-headline-sm text-on-surface leading-tight text-center">{conflict.spoken.label}</span>
            <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">आपने बोला • You said</span>
          </button>

          <button
            data-testid="choose-photo"
            className="min-h-[148px] rounded-xl bg-surface-container-high border-2 border-transparent active:border-primary active:scale-[0.97] transition-all flex flex-col items-center justify-center gap-2 p-space-sm shadow-sm"
            type="button"
            onClick={() => choose('photo')}
          >
            <div className="relative w-16 h-16 rounded-lg overflow-hidden bg-surface-container-highest shadow-sm">
              {photoUrl ? (
                <img alt="" className="w-full h-full object-cover" src={photoUrl} />
              ) : (
                <Icon name="photo_camera" className="text-[32px] text-secondary absolute inset-0 m-auto w-fit h-fit" />
              )}
              {photoSwatch && (
                <span
                  className="absolute bottom-1 right-1 w-6 h-6 rounded-full border-2 border-surface-container-lowest shadow"
                  style={{ background: photoSwatch }}
                />
              )}
            </div>
            <span className="font-headline-sm text-headline-sm text-on-surface leading-tight text-center">{conflict.photo.label}</span>
            <span className="font-label-english-secondary text-label-english-secondary text-on-surface-variant">फ़ोटो में • In the photo</span>
          </button>
        </div>
      </div>
    </div>
  );
}
