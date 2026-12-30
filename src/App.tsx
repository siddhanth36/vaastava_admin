import { lazy, Suspense, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { useAuth, type Capability } from "./auth/AuthContext";
import { AppShell } from "./components/layout/AppShell";
import { ForgotPasswordPage, LoginPage, ResetPasswordPage } from "./pages/Auth";

const Overview = lazy(() => import("./pages/Overview"));
const Clients = lazy(() => import("./pages/Clients").then((m) => ({ default: m.ClientsPage })));
const ClientDetail = lazy(() => import("./pages/Clients").then((m) => ({ default: m.ClientDetailPage })));
const Bookings = lazy(() => import("./pages/Bookings").then((m) => ({ default: m.BookingsPage })));
const BookingDetail = lazy(() => import("./pages/Bookings").then((m) => ({ default: m.BookingDetailPage })));
const Payments = lazy(() => import("./pages/Payments").then((m) => ({ default: m.PaymentsPage })));
const PaymentDetail = lazy(() => import("./pages/Payments").then((m) => ({ default: m.PaymentDetailPage })));
const Services = lazy(() => import("./pages/Services"));
const Pricing = lazy(() => import("./pages/Pricing"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Settings = lazy(() => import("./pages/Settings"));
const Calendar = lazy(() => import("./pages/Calendar"));
const FollowUps = lazy(() => import("./pages/FollowUps"));
const Availability = lazy(() => import("./pages/Availability"));
const Automation = lazy(() => import("./pages/Automation"));
const Communications = lazy(() => import("./pages/Communications"));
// Phase 4 · Analytics
const AnalyticsOverview = lazy(() => import("./pages/analytics/AnalyticsOverview"));
const AnalyticsRevenue = lazy(() => import("./pages/analytics/Revenue"));
const AnalyticsSources = lazy(() => import("./pages/analytics/Sources"));
const AnalyticsFunnel = lazy(() => import("./pages/analytics/Funnel"));
const AnalyticsServices = lazy(() => import("./pages/analytics/Services"));
const AnalyticsCustomers = lazy(() => import("./pages/analytics/Customers"));
// Phase 5 · Staff and private messaging
const Messages = lazy(() => import("./pages/Messages"));
const Staff = lazy(() => import("./pages/Staff"));
const StaffDetail = lazy(() => import("./pages/Staff").then((m) => ({ default: m.StaffDetailPage })));
const StaffWorkspace = lazy(() => import("./pages/StaffWorkspace"));
// Phase 10 · Website content (testimonials, informational price list)
const Testimonials = lazy(() => import("./pages/Website").then((m) => ({ default: m.TestimonialsPage })));
const PriceListAdmin = lazy(() => import("./pages/Website").then((m) => ({ default: m.PriceListPage })));

function Splash() {
  return (
    <div className="flex min-h-svh items-center justify-center" aria-busy="true">
      <span className="t-label text-ink-faint">Vaastava CRM</span>
    </div>
  );
}

/** Convenience guard only — every API call is independently authorised on the server. */
function RequireAuth({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const loc = useLocation();
  if (status === "loading") return <Splash />;
  if (status === "anonymous") return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

function NotFound() {
  return (
    <div className="card p-10 text-center">
      <p className="t-title">Not found</p>
      <p className="mt-2 text-sm text-ink-soft">This page doesn’t exist.</p>
    </div>
  );
}

/** Pages that need a permission render a clear refusal instead (the server refuses the data anyway). */
function NeedPermission({ p, children }: { p: Capability | Capability[]; children: ReactNode }) {
  const { can } = useAuth();
  if ([p].flat().some(can)) return <>{children}</>;
  return (
    <div className="card p-10 text-center">
      <p className="t-title">No access</p>
      <p className="mt-2 text-sm text-ink-soft">Your account does not have access to this section. Ask a super administrator if you need it.</p>
    </div>
  );
}

export function App() {
  const { status, isStaff } = useAuth();
  // Employees get their own private workspace — never the CRM shell.
  if (status === "authenticated" && isStaff)
    return (
      <Routes>
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="*" element={<Suspense fallback={<Splash />}><StaffWorkspace /></Suspense>} />
      </Routes>
    );
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />
      <Route path="/reset-password" element={<ResetPasswordPage />} />
      <Route
        element={
          <RequireAuth>
            <Suspense fallback={<div className="skeleton h-96" />}>
              <AppShell />
            </Suspense>
          </RequireAuth>
        }
      >
        <Route index element={<NeedPermission p="dashboard.view"><Overview /></NeedPermission>} />
        <Route path="clients" element={<NeedPermission p="clients.view"><Clients /></NeedPermission>} />
        <Route path="clients/:id" element={<NeedPermission p="clients.view"><ClientDetail /></NeedPermission>} />
        <Route path="bookings" element={<NeedPermission p="bookings.view"><Bookings /></NeedPermission>} />
        <Route path="bookings/:id" element={<NeedPermission p="bookings.view"><BookingDetail /></NeedPermission>} />
        <Route path="payments" element={<NeedPermission p={["payments.view", "payments.status"]}><Payments /></NeedPermission>} />
        <Route path="payments/:id" element={<NeedPermission p="payments.view"><PaymentDetail /></NeedPermission>} />
        <Route path="services" element={<NeedPermission p="services.manage"><Services /></NeedPermission>} />
        <Route path="pricing" element={<NeedPermission p="pricing.view"><Pricing /></NeedPermission>} />
        <Route path="notifications" element={<NeedPermission p="dashboard.view"><Notifications /></NeedPermission>} />
        <Route path="settings" element={<Settings />} />
        <Route path="calendar" element={<NeedPermission p="appointments.view"><Calendar /></NeedPermission>} />
        <Route path="follow-ups" element={<NeedPermission p="followups.manage"><FollowUps /></NeedPermission>} />
        <Route path="availability" element={<NeedPermission p="availability.view"><Availability /></NeedPermission>} />
        <Route path="automation" element={<NeedPermission p="automation.view"><Automation /></NeedPermission>} />
        <Route path="communications" element={<NeedPermission p="communications.view"><Communications /></NeedPermission>} />
        <Route path="analytics" element={<NeedPermission p="analytics.finance"><AnalyticsOverview /></NeedPermission>} />
        <Route path="analytics/revenue" element={<NeedPermission p="analytics.finance"><AnalyticsRevenue /></NeedPermission>} />
        <Route path="analytics/sources" element={<NeedPermission p="analytics.marketing"><AnalyticsSources /></NeedPermission>} />
        <Route path="analytics/funnel" element={<NeedPermission p="analytics.view"><AnalyticsFunnel /></NeedPermission>} />
        <Route path="analytics/services" element={<NeedPermission p="analytics.finance"><AnalyticsServices /></NeedPermission>} />
        <Route path="analytics/customers" element={<NeedPermission p="analytics.finance"><AnalyticsCustomers /></NeedPermission>} />
        <Route path="messages" element={<NeedPermission p="staff.messages"><Messages /></NeedPermission>} />
        <Route path="staff" element={<NeedPermission p="staff.manage"><Staff /></NeedPermission>} />
        <Route path="staff/:id" element={<NeedPermission p="staff.manage"><StaffDetail /></NeedPermission>} />
        <Route path="website/testimonials" element={<NeedPermission p="website.manage"><Testimonials /></NeedPermission>} />
        <Route path="website/price-list" element={<NeedPermission p="website.manage"><PriceListAdmin /></NeedPermission>} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  );
}
