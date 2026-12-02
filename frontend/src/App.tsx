import { Suspense, lazy, useEffect, useLayoutEffect } from "react";
import { Redirect, Route, Router as WouterRouter, Switch, useLocation } from "wouter";
import { LanguageProvider, useLanguage } from "@/contexts/LanguageContext";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { ConsentBanner } from "@/components/ds/ConsentBanner";
import { track } from "@/lib/analytics";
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

function getImmediateRouteTitle(pathname: string, lang: "en" | "es"): string {
  const path = pathname.replace(/\/+$/, "") || "/";
  const isEs = lang === "es";

  if (path === "/") {
    return isEs
      ? "Check the Lease · Revisa tu contrato antes de firmar"
      : "Check the Lease · Check your lease before you sign";
  }
  if (path === "/check" || path === "/upload") {
    return isEs ? "Revisar mi contrato · Check the Lease" : "Check my lease · Check the Lease";
  }
  if (path === "/results/demo") {
    return isEs
      ? "Tu reporte de contrato de California · Check the Lease"
      : "Your California lease report · Check the Lease";
  }
  if (path.startsWith("/results/")) {
    return isEs ? "Tu reporte de contrato · Check the Lease" : "Your lease report · Check the Lease";
  }
  if (path === "/states" || path === "/resources") {
    return isEs
      ? "Guías por estado y ayuda gratis · Check the Lease"
      : "State guides and free legal help · Check the Lease";
  }
  if (path.startsWith("/states/")) {
    return isEs ? "Reglas por estado · Check the Lease" : "State renter rules · Check the Lease";
  }
  if (path === "/how-it-works") {
    return isEs ? "Cómo funciona · Check the Lease" : "How it works · Check the Lease";
  }
  if (path === "/how-its-built") {
    return isEs
      ? "Cómo está hecho · Arquitectura de Check the Lease"
      : "How it's built · Check the Lease architecture";
  }
  if (path === "/about") {
    return isEs ? "Acerca de · Check the Lease" : "About · Check the Lease";
  }
  if (path === "/build-log") {
    return isEs ? "Diario de construcción · Check the Lease" : "Build log · Check the Lease";
  }
  if (path === "/privacy") {
    return isEs ? "Política de privacidad · Check the Lease" : "Privacy Policy · Check the Lease";
  }
  if (path === "/terms") {
    return isEs ? "Términos de uso · Check the Lease" : "Terms of Use · Check the Lease";
  }
  return isEs ? "Página no encontrada · Check the Lease" : "Page not found · Check the Lease";
}

function UploadRedirect() {
  const search = typeof window !== "undefined" ? window.location.search : "";
  return <Redirect to={`/check${search}`} replace />;
}

function RouteChromeSync() {
  const [loc] = useLocation();
  const { lang } = useLanguage();

  useLayoutEffect(() => {
    document.title = getImmediateRouteTitle(loc, lang);
  }, [loc, lang]);

  useEffect(() => {
    if (!window.location.hash) {
      window.scrollTo(0, 0);
    }
    track("page_view", { page: loc, language: lang });
  }, [loc, lang]);

  return null;
}

function PageFallback() {
  return <div className="min-h-dvh bg-[var(--paper)]" aria-busy="true" />;
}

function AppRoutes() {
  return (
    <>
      <RouteChromeSync />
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
      <ErrorBoundary>
        <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
          <AppRoutes />
          <ConsentBanner />
        </WouterRouter>
      </ErrorBoundary>
    </LanguageProvider>
  );
}
