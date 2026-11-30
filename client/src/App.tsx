import { lazy, Suspense, useEffect } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { ErrorBoundary, PageLoading } from './components/ErrorBoundary';

// Each screen is its own chunk (fast first paint); the service worker precaches all of them.
const screens = {
  Welcome: () => import('./pages/Welcome'),
  Setup: () => import('./pages/Setup'),
  Camera: () => import('./pages/Camera'),
  Speak: () => import('./pages/Speak'),
  ListingPreview: () => import('./pages/ListingPreview'),
  Published: () => import('./pages/Published'),
  MyShop: () => import('./pages/MyShop'),
  ProductPage: () => import('./pages/ProductPage'),
};
const Welcome = lazy(screens.Welcome);
const Setup = lazy(screens.Setup);
const Camera = lazy(screens.Camera);
const Speak = lazy(screens.Speak);
const ListingPreview = lazy(screens.ListingPreview);
const Published = lazy(screens.Published);
const MyShop = lazy(screens.MyShop);
const ProductPage = lazy(screens.ProductPage);

/**
 * Loads every screen's code once the app is idle. A seller who opens the app with network and then
 * loses it can still move to any screen (a module that was never loaded can't be imported once the
 * page is offline, even with the file in the service worker cache).
 */
export function preloadScreens() {
  const run = () => Object.values(screens).forEach((load) => void load().catch(() => {}));
  if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(run, { timeout: 4000 });
  else setTimeout(run, 2000);
}

/** Phone-width column; fixed headers/bars use the same max-w-app. */
function Shell() {
  const { pathname } = useLocation();
  // Block body: newer Chrome returns a Promise from scrollTo, which React would try to call as the cleanup.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-app flex-col bg-surface">
      <ErrorBoundary resetKey={pathname}>
        <Suspense fallback={<PageLoading />}>
          <Outlet />
        </Suspense>
      </ErrorBoundary>
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Welcome />} />
        <Route path="setup" element={<Setup />} />
        <Route path="camera" element={<Camera />} />
        <Route path="speak" element={<Speak />} />
        <Route path="preview" element={<ListingPreview />} />
        <Route path="published" element={<Published />} />
        <Route path="shop" element={<MyShop />} />
        <Route path="p/:id" element={<ProductPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
