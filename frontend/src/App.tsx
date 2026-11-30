import { Suspense, lazy, useEffect } from "react";
import { Redirect, Route, Router as WouterRouter, Switch, useLocation } from "wouter";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentBanner } from "@/components/ds";
import Home from "@/pages/home";

const CheckPage = lazy(() => import("@/pages/check"));
const Results = lazy(() => import("@/pages/results"));
const StatesPage = lazy(() => import("@/pages/states"));
const StateDetailPage = lazy(() => import("@/pages/state-detail"));
const HowItsBuilt = lazy(() => import("@/pages/how-its-built"));
const HowItWorks = lazy(() => import("@/pages/how-it-works"));
const About = lazy(() => import("@/pages/about"));
const BuildLog = lazy(() => import("@/pages/build-log"));
const Privacy = lazy(() => import("@/pages/privacy"));
const Terms = lazy(() => import("@/pages/terms"));
const NotFound = lazy(() => import("@/pages/not-found"));

function UploadRedirect() {
  const search = typeof window !== "undefined" ? window.location.search : "";
  return <Redirect to={`/check${search}`} replace />;
}

function ScrollToTop() {
  const [loc] = useLocation();
  useEffect(() => {
    if (!window.location.hash) {
      window.scrollTo(0, 0);
    }
  }, [loc]);
  return null;
}

function PageFallback() {
  return <div className="min-h-dvh bg-[var(--paper)]" aria-busy="true" />;
}

function AppRoutes() {
  return (
    <>
      <ScrollToTop />
      <Suspense fallback={<PageFallback />}>
        <Switch>
          <Route path="/" component={Home} />
          <Route path="/check" component={CheckPage} />
          <Route path="/upload" component={UploadRedirect} />
          <Route path="/results/:id" component={Results} />
          <Route path="/states" component={StatesPage} />
          <Route path="/states/:code" component={StateDetailPage} />
          <Route path="/resources">{() => <Redirect to="/states" replace />}</Route>
          <Route path="/how-its-built" component={HowItsBuilt} />
          <Route path="/how-it-works" component={HowItWorks} />
          <Route path="/about" component={About} />
          <Route path="/build-log" component={BuildLog} />
          <Route path="/privacy" component={Privacy} />
          <Route path="/terms" component={Terms} />
          <Route component={NotFound} />
        </Switch>
      </Suspense>
    </>
  );
}

export default function App() {
  return (
    <LanguageProvider>
      <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
        <AppRoutes />
        <ConsentBanner />
      </WouterRouter>
    </LanguageProvider>
  );
}
