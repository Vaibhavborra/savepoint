import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthProvider } from './lib/auth';
import { ToastProvider } from './lib/toast';
import { configured } from './lib/supabase';
import { OverlayProvider } from './components/Overlays';
import { RequireAuth, Shell } from './components/Layout';
import { Spinner } from './components/ui';
import Home from './pages/Home';
import { Setup, NotFound, About, Privacy, Terms } from './pages/Static';
import { SignIn, SignUp, Forgot, ResetPassword, Callback, Mfa, Welcome } from './pages/Auth';

const Game = lazy(() => import('./pages/Game'));
const Browse = lazy(() => import('./pages/Browse'));
const Profile = lazy(() => import('./pages/Profile'));
const Review = lazy(() => import('./pages/Review'));
const ForYou = lazy(() => import('./pages/ForYou'));
const Settings = lazy(() => import('./pages/Settings'));
const Import = lazy(() => import('./pages/Import'));
const ListsHome = lazy(() => import('./pages/Lists').then((m) => ({ default: m.ListsHome })));
const ListView = lazy(() => import('./pages/Lists').then((m) => ({ default: m.ListView })));
const ListEdit = lazy(() => import('./pages/Lists').then((m) => ({ default: m.ListEdit })));
const Search = lazy(() => import('./pages/Social').then((m) => ({ default: m.Search })));
const Members = lazy(() => import('./pages/Social').then((m) => ({ default: m.Members })));
const Activity = lazy(() => import('./pages/Social').then((m) => ({ default: m.Activity })));
const AllReviews = lazy(() => import('./pages/Social').then((m) => ({ default: m.AllReviews })));

const qc = new QueryClient({
  defaultOptions: {
    queries: { retry: (n, e) => n < 2 && !/not found|invalid/i.test(String((e as Error)?.message)), refetchOnWindowFocus: false, staleTime: 30_000 },
  },
});

const auth = (el: React.ReactNode) => <RequireAuth>{el}</RequireAuth>;

export default function App() {
  return (
    <QueryClientProvider client={qc}>
      <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
        <ToastProvider>
          <AuthProvider>
            <OverlayProvider>
              <Suspense fallback={<Spinner />}>
                <Routes>
                  <Route element={<Shell />}>
                    {configured ? (
                      <>
                        <Route index element={<Home />} />
                        <Route path="games" element={<Browse />} />
                        <Route path="game/:slug" element={<Game />} />
                        <Route path="search" element={<Search />} />
                        <Route path="u/:username" element={<Profile />} />
                        <Route path="u/:username/:tab" element={<Profile />} />
                        <Route path="review/:id" element={<Review />} />
                        <Route path="reviews" element={<AllReviews />} />
                        <Route path="lists" element={<ListsHome />} />
                        <Route path="lists/new" element={auth(<ListEdit />)} />
                        <Route path="list/:id" element={<ListView />} />
                        <Route path="list/:id/edit" element={auth(<ListEdit />)} />
                        <Route path="members" element={<Members />} />
                        <Route path="activity" element={auth(<Activity />)} />
                        <Route path="for-you" element={auth(<ForYou />)} />
                        <Route path="settings" element={auth(<Settings />)} />
                        <Route path="import" element={auth(<Import />)} />
                        <Route path="welcome" element={auth(<Welcome />)} />
                        <Route path="signin" element={<SignIn />} />
                        <Route path="signup" element={<SignUp />} />
                        <Route path="auth/forgot" element={<Forgot />} />
                        <Route path="auth/reset" element={<ResetPassword />} />
                        <Route path="auth/callback" element={<Callback />} />
                        <Route path="auth/mfa" element={<Mfa />} />
                      </>
                    ) : <Route index element={<Setup />} />}
                    <Route path="about" element={<About />} />
                    <Route path="privacy" element={<Privacy />} />
                    <Route path="terms" element={<Terms />} />
                    <Route path="*" element={configured ? <NotFound /> : <Setup />} />
                  </Route>
                </Routes>
              </Suspense>
            </OverlayProvider>
          </AuthProvider>
        </ToastProvider>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
