import { useEffect } from "react";
import { Redirect, Route, Router as WouterRouter, Switch, useLocation } from "wouter";
import { LanguageProvider } from "@/contexts/LanguageContext";
import { ConsentBanner } from "@/components/ds";
import Home from "@/pages/home";
import CheckPage from "@/pages/check";
import Results from "@/pages/results";
import StatesPage from "@/pages/states";
import StateDetailPage from "@/pages/state-detail";
import HowItsBuilt from "@/pages/how-its-built";
import HowItWorks from "@/pages/how-it-works";
import About from "@/pages/about";
import BuildLog from "@/pages/build-log";
import Privacy from "@/pages/privacy";
import Terms from "@/pages/terms";
import NotFound from "@/pages/not-found";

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

function AppRoutes() {
  return (
    <>
      <ScrollToTop />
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
