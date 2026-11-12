import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { lazy, Suspense } from 'react';
import { Route, Switch, Router as WouterRouter } from 'wouter';
import ArtworkManager from './pages/ArtworkManager';
import MountainQueue from './pages/MountainQueue';
import ActivityReview from './pages/ActivityReview';
import Expeditions from './pages/Expeditions';
import RouteReviews from './pages/RouteReviews';
import AdsDashboard from './pages/AdsDashboard';
import { Toaster } from '@/components/ui/sonner';

const UiAssetsPage = lazy(() => import('./pages/UiAssetsPage'));

const AssetGallery = import.meta.env.DEV
  ? lazy(() => import('./pages/AssetGallery'))
  : null;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

function NotFound() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-background text-foreground">
      <div className="text-center">
        <h1 className="text-2xl font-bold">404 - Not Found</h1>
        <p className="mt-2 text-sm text-muted-foreground">The page you are looking for does not exist.</p>
      </div>
    </div>
  );
}

function DevAssetGalleryRoute() {
  if (!AssetGallery) return <NotFound />;
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <AssetGallery />
    </Suspense>
  );
}

function UiAssetsRoute() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <UiAssetsPage />
    </Suspense>
  );
}

function Router() {
  return (
    <Switch>
      <Route path="/" component={ArtworkManager} />
      <Route path="/mountains" component={MountainQueue} />
      <Route path="/activity-review" component={ActivityReview} />
      <Route path="/expeditions" component={Expeditions} />
      {import.meta.env.DEV && <Route path="/route-reviews" component={RouteReviews} />}
      <Route path="/ads" component={AdsDashboard} />
      <Route path="/ui-assets" component={UiAssetsRoute} />
      {import.meta.env.DEV && <Route path="/assets" component={DevAssetGalleryRoute} />}
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <Router />
        <Toaster />
      </WouterRouter>
    </QueryClientProvider>
  );
}

export default App;
