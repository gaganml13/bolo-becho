import { NavLink, useNavigate } from 'react-router-dom';
import { Icon } from './Icon';
import { MicButton } from './MicButton';

const tabClass = (on: boolean) =>
  `flex flex-col items-center justify-center min-w-[56px] min-h-[56px] transition-colors ${
    on ? 'text-primary font-bold' : 'text-on-surface-variant hover:text-primary'
  }`;

/**
 * Bottom tab bar + floating "बोलिए • Speak" mic used on My Shop and Published.
 * The mic starts the add-item flow. `active` forces a highlighted tab on
 * screens that aren't a tab route themselves (Published shows "My Shop").
 */
export function BottomNav({ active }: { active?: 'shop' | 'add' }) {
  const navigate = useNavigate();
  const tab = (name: 'shop' | 'add') => ({ isActive }: { isActive: boolean }) => tabClass(isActive || active === name);

  return (
    <>
      <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-50 flex flex-col items-center pointer-events-none">
        <div className="mb-1 px-3 py-1 rounded-full bg-primary text-on-primary font-caption text-caption shadow-[0_4px_12px_rgba(144,77,0,0.3)] flex items-center gap-1">
          <Icon name="graphic_eq" className="text-[16px]" />
          <span>बोलिए • Speak</span>
        </div>
        <div className="pointer-events-auto">
          <MicButton
            listening={false}
            variant="gradient"
            halo="none"
            iconClassName="text-[44px]"
            ariaLabel="Voice Dictation Mic"
            onPress={() => navigate('/camera')}
          />
        </div>
      </div>
      <nav className="fixed bottom-0 inset-x-0 mx-auto max-w-app z-40 pb-safe bg-surface/95 backdrop-blur-xl shadow-[0_-6px_20px_rgba(45,58,140,0.06)]">
        <div className="h-20 px-margin flex items-center justify-between">
          <NavLink to="/shop" className={tab('shop')}>
            <Icon name="storefront" className="text-[30px]" />
            <span className="font-caption text-caption font-semibold leading-tight">मेरी दुकान</span>
            <span className="font-label-english-secondary text-[11px] leading-tight">My Shop</span>
          </NavLink>
          <div className="w-24" />
          <NavLink to="/camera" className={tab('add')}>
            <Icon name="add_a_photo" className="text-[30px]" />
            <span className="font-caption text-caption font-semibold leading-tight">नया सामान</span>
            <span className="font-label-english-secondary text-[11px] leading-tight">Add Item</span>
          </NavLink>
        </div>
      </nav>
    </>
  );
}
