import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { useEffect, lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { vendorAPI } from './api/api'
import useAuthStore from './store/useAuthStore'
import { connectSocket, disconnectSocket } from './realtime/socket'
import LoadingScreen from './components/ui/LoadingScreen'

// ─── Code splitting ───────────────────────────────────────────────────────────
// Every page is lazy-loaded. Before this, a customer opening the app downloaded
// the entire vendor console, the rider app, AND the admin dashboard — code they
// will never run. On Zimbabwean mobile data that's real money spent on the first
// load. Now each role pulls only its own screens, on demand.

// Auth / onboarding
const OnboardingPage = lazy(() => import('./pages/onboarding/OnboardingPage'))
const LoginPage      = lazy(() => import('./pages/auth/LoginPage'))
const RegisterPage   = lazy(() => import('./pages/auth/RegisterPage'))

// Customer
const HomePage      = lazy(() => import('./pages/home/HomePage'))
const VendorPage    = lazy(() => import('./pages/home/VendorPage'))
const ErrandPage    = lazy(() => import('./pages/home/ErrandPage'))
const CartPage      = lazy(() => import('./pages/order/CartPage'))
const CheckoutPage  = lazy(() => import('./pages/order/CheckoutPage'))
const OrdersPage    = lazy(() => import('./pages/order/OrdersPage'))
const OrderDetail   = lazy(() => import('./pages/order/OrderDetail'))
const TrackingPage  = lazy(() => import('./pages/tracking/TrackingPage'))
const ProfilePage   = lazy(() => import('./pages/profile/ProfilePage'))
const FavoritesPage = lazy(() => import('./pages/profile/FavoritesPage'))
const AddressesPage = lazy(() => import('./pages/profile/AddressesPage'))
const CustomerSupportPage = lazy(() => import('./pages/profile/CustomerSupportPage'))
const CustomerFAQPage = lazy(() => import('./pages/profile/CustomerFAQPage'))
const CustomerAboutPage = lazy(() => import('./pages/profile/CustomerAboutPage'))
const NotificationsPage = lazy(() => import('./pages/profile/NotificationsPage'))

// Rider
const RiderHome        = lazy(() => import('./pages/rider/RiderHome'))
const RiderDelivery    = lazy(() => import('./pages/rider/RiderDelivery'))
const RiderNegotiate   = lazy(() => import('./pages/rider/RiderNegotiate'))
const RiderEarnings    = lazy(() => import('./pages/rider/RiderEarnings'))
const RiderProfilePage = lazy(() => import('./pages/rider/RiderProfilePage'))

// Vendor (tablet console)
const VendorCampaigns = lazy(() => import('./pages/vendor/VendorCampaigns'))
const AdminCampaigns = lazy(() => import('./pages/admin/AdminCampaigns'))
const VendorHome       = lazy(() => import('./pages/vendor/VendorHome'))
const VendorOrders     = lazy(() => import('./pages/vendor/VendorOrders'))
const VendorMenu       = lazy(() => import('./pages/vendor/VendorMenu'))
const VendorSettings   = lazy(() => import('./pages/vendor/VendorSettings'))
const VendorAnalytics  = lazy(() => import('./pages/vendor/VendorAnalytics'))
const VendorOnboarding = lazy(() => import('./pages/vendor/VendorOnboarding'))
const VendorAddBranch  = lazy(() => import('./pages/vendor/VendorAddBranch'))

// Admin
const AdminHome = lazy(() => import('./pages/admin/AdminHome'))

const FinanceEventEngine = lazy(() => import('./pages/admin/FinanceEventEngine'))
const FinancePostingCenter = lazy(() => import('./pages/admin/FinancePostingCenter'))
const FinanceDeliveryMonitor = lazy(() => import('./pages/admin/FinanceDeliveryMonitor'))
const FinanceDeadLetterQueue = lazy(() => import('./pages/admin/FinanceDeadLetterQueue'))
const FinanceReliabilityDashboard = lazy(() => import('./pages/admin/FinanceReliabilityDashboard'))
const PaymentFinanceReconciliation = lazy(() => import('./pages/admin/PaymentFinanceReconciliation'))
const OrderFinanceReconciliation = lazy(() => import('./pages/admin/OrderFinanceReconciliation'))
const VendorSettlementDashboard = lazy(() => import('./pages/admin/VendorSettlementDashboard'))
const VendorSettlementReconciliation = lazy(() => import('./pages/admin/VendorSettlementReconciliation'))
const MzayaPayoutDashboard = lazy(() => import('./pages/admin/MzayaPayoutDashboard'))
const MzayaPayoutReconciliation = lazy(() => import('./pages/admin/MzayaPayoutReconciliation'))
const ProcurementFinanceDashboard = lazy(() => import('./pages/admin/ProcurementFinanceDashboard'))
const ProcurementFinanceReconciliation = lazy(() => import('./pages/admin/ProcurementFinanceReconciliation'))
const TreasuryFinanceDashboard = lazy(() => import('./pages/admin/TreasuryFinanceDashboard'))
const TreasuryFinanceReconciliation = lazy(() => import('./pages/admin/TreasuryFinanceReconciliation'))
const TaxFinanceDashboard = lazy(() => import('./pages/admin/TaxFinanceDashboard'))
const TaxFinanceReconciliation = lazy(() => import('./pages/admin/TaxFinanceReconciliation'))
const FinanceCutoverDashboard = lazy(() => import('./pages/admin/FinanceCutoverDashboard'))
const CrossDomainReconciliationDashboard = lazy(() => import('./pages/admin/CrossDomainReconciliationDashboard'))


// Layout — always needed, so not lazy.
import RiderBottomNav  from './components/layout/RiderBottomNav'
import VendorSideRail  from './components/layout/VendorSideRail'

// ─── Route guards ─────────────────────────────────────────────────────────────

// Signed in?
function ProtectedRoute({ children }) {
  const token = useAuthStore((s) => s.token)
  if (!token) return <Navigate to="/welcome" replace />
  return children
}

// Signed in AND holding the right role.
//
// Previously every route used ProtectedRoute, which only asked "is there a
// token?" — so a logged-in customer could type /admin and the admin dashboard
// would render. The backend correctly refused the API calls, so no data leaked,
// but the customer got a broken shell of a page they should never see. The UI
// should refuse the navigation too.
function RoleRoute({ allow, children }) {
  const token = useAuthStore((s) => s.token)
  const user  = useAuthStore((s) => s.user)

  if (!token) return <Navigate to="/welcome" replace />
  // Send them to their own home rather than a dead end.
  if (!allow.includes(user?.role)) return <Navigate to="/" replace />
  return children
}

function GuestRoute({ children }) {
  const token = useAuthStore((s) => s.token)
  if (token) return <Navigate to="/" replace />
  return children
}

function RootRedirect() {
  const user = useAuthStore((s) => s.user)
  if (!user) return <Navigate to="/welcome" replace />
  if (user.role === 'rider')  return <Navigate to="/rider"  replace />
  if (user.role === 'vendor') return <Navigate to="/vendor" replace />
  if (user.role === 'admin')  return <Navigate to="/admin"  replace />
  return <Navigate to="/home" replace />
}

// Check business ownership before mounting any vendor dashboard queries.
function VendorBusinessGate({ children }) {
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['vendor-onboarding-branches'],
    queryFn: () => vendorAPI.branches().then((response) => response.data.branches),
    retry: 1,
  })
  if (isLoading) return <LoadingScreen message="Checking your business..." />
  if (isError) return (
    <div className="mx-auto mt-20 max-w-md rounded-3xl bg-white p-8 text-center shadow-sm">
      <h1 className="text-xl font-semibold text-[#052A25]">Could not load your business</h1>
      <p className="mt-3 text-sm text-gray-600">Check your connection and try again.</p>
      <button type="button" onClick={() => refetch()} className="mt-6 rounded-xl bg-[#052A25] px-6 py-3 font-semibold text-white">Try again</button>
    </div>
  )
  if (!Array.isArray(data) || data.length === 0) return <Navigate to="/vendor/setup" replace />
  return children
}

// Vendor pages render full-width (tablet); everything else stays phone-width.
function AppShell() {
  const user  = useAuthStore((s) => s.user)
  const token = useAuthStore((s) => s.token)
  const role  = user?.role
  const location = useLocation()

  const isVendorArea = role === 'vendor' && location.pathname.startsWith('/vendor')

  // Vendor console: full-width tablet layout with a left side rail.
  if (token && isVendorArea) {
    if (location.pathname === '/vendor/setup') return (
      <div className="min-h-screen bg-[#F7FAF8]">
        <Suspense fallback={<LoadingScreen message="Loading business setup..." />}>
          <RoleRoute allow={['vendor']}><VendorOnboarding /></RoleRoute>
        </Suspense>
      </div>
    )
    return (
      <div className="min-h-screen bg-gray-100 flex">
        <VendorBusinessGate><VendorSideRail /></VendorBusinessGate>
        <main className="flex-1 min-w-0 h-screen overflow-hidden">
          <Suspense fallback={<LoadingScreen message="Loading..." />}>
            <Routes>
              <Route path="/vendor"              element={<RoleRoute allow={['vendor']}><VendorBusinessGate><VendorHome /></VendorBusinessGate></RoleRoute>} />
              <Route path="/vendor/orders"       element={<RoleRoute allow={['vendor']}><VendorBusinessGate><VendorOrders /></VendorBusinessGate></RoleRoute>} />
              <Route path="/vendor/menu"         element={<RoleRoute allow={['vendor']}><VendorBusinessGate><VendorMenu /></VendorBusinessGate></RoleRoute>} />
              <Route path="/vendor/settings"     element={<RoleRoute allow={['vendor']}><VendorBusinessGate><VendorSettings /></VendorBusinessGate></RoleRoute>} />
              <Route path="/vendor/campaigns"  element={<RoleRoute allow={['vendor']}><VendorBusinessGate><VendorCampaigns /></VendorBusinessGate></RoleRoute>} />
              <Route path="/vendor/analytics"    element={<RoleRoute allow={['vendor']}><VendorBusinessGate><VendorAnalytics /></VendorBusinessGate></RoleRoute>} />
              <Route path="/vendor/branches/new" element={<RoleRoute allow={['vendor']}><VendorBusinessGate><VendorAddBranch /></VendorBusinessGate></RoleRoute>} />
              <Route path="*" element={<Navigate to="/vendor" replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    )
  }


  const isAdminArea =
    role === 'admin' &&
    location.pathname.startsWith('/admin')

  if (token && isAdminArea) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Suspense fallback={<LoadingScreen message="Loading..." />}>
          <Routes>
            <Route path="/admin" element={<RoleRoute allow={['admin']}><AdminHome /></RoleRoute>} />
            <Route path="/admin/campaigns" element={<RoleRoute allow={['admin']}><AdminCampaigns /></RoleRoute>} />
            <Route path="/admin/finance/events" element={<RoleRoute allow={['admin']}><FinanceEventEngine /></RoleRoute>} />
            <Route path="/admin/finance/posting" element={<RoleRoute allow={['admin']}><FinancePostingCenter /></RoleRoute>} />
            <Route path="/admin/finance/delivery" element={<RoleRoute allow={['admin']}><FinanceDeliveryMonitor /></RoleRoute>} />
            <Route path="/admin/finance/dead-letters" element={<RoleRoute allow={['admin']}><FinanceDeadLetterQueue /></RoleRoute>} />
            <Route path="/admin/finance/reliability" element={<RoleRoute allow={['admin']}><FinanceReliabilityDashboard /></RoleRoute>} />
            <Route path="/admin/finance/payment-reconciliation" element={<RoleRoute allow={['admin']}><PaymentFinanceReconciliation /></RoleRoute>} />
            <Route path="/admin/finance/order-reconciliation" element={<RoleRoute allow={['admin']}><OrderFinanceReconciliation /></RoleRoute>} />
            <Route path="/admin/finance/vendor-settlements" element={<RoleRoute allow={['admin']}><VendorSettlementDashboard /></RoleRoute>} />
            <Route path="/admin/finance/vendor-settlements/reconciliation" element={<RoleRoute allow={['admin']}><VendorSettlementReconciliation /></RoleRoute>} />
            <Route path="/admin/finance/mzaya-payouts" element={<RoleRoute allow={['admin']}><MzayaPayoutDashboard /></RoleRoute>} />
            <Route path="/admin/finance/mzaya-payouts/reconciliation" element={<RoleRoute allow={['admin']}><MzayaPayoutReconciliation /></RoleRoute>} />
            <Route path="/admin/finance/procurement" element={<RoleRoute allow={['admin']}><ProcurementFinanceDashboard /></RoleRoute>} />
            <Route path="/admin/finance/procurement/reconciliation" element={<RoleRoute allow={['admin']}><ProcurementFinanceReconciliation /></RoleRoute>} />
            <Route path="/admin/finance/treasury" element={<RoleRoute allow={['admin']}><TreasuryFinanceDashboard /></RoleRoute>} />
            <Route path="/admin/finance/treasury/reconciliation" element={<RoleRoute allow={['admin']}><TreasuryFinanceReconciliation /></RoleRoute>} />
            <Route path="/admin/finance/tax" element={<RoleRoute allow={['admin']}><TaxFinanceDashboard /></RoleRoute>} />
            <Route path="/admin/finance/tax/reconciliation" element={<RoleRoute allow={['admin']}><TaxFinanceReconciliation /></RoleRoute>} />
            <Route path="/admin/finance/cutover" element={<RoleRoute allow={['admin']}><FinanceCutoverDashboard /></RoleRoute>} />
            <Route path="/admin/finance/reconciliation" element={<RoleRoute allow={['admin']}><CrossDomainReconciliationDashboard /></RoleRoute>} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </Suspense>
      </div>
    )
  }

  // Shared responsive content widths for authenticated routes. Auth screens remain compact.
  const customerBrowse = role === 'customer' && (location.pathname === '/home' || location.pathname.startsWith('/vendor/'))
  const shellWidth = token && customerBrowse ? 'max-w-[1280px]' : token && ['customer', 'rider'].includes(role) ? 'max-w-[960px]' : 'max-w-md'
  return (
    <div className={`min-h-screen bg-[var(--mzaya-background)] mx-auto w-full ${shellWidth}`}>
      <Suspense fallback={<LoadingScreen message="Loading..." />}>
        <Routes>
          <Route path="/welcome"  element={<GuestRoute><OnboardingPage /></GuestRoute>} />
          <Route path="/login"    element={<GuestRoute><LoginPage /></GuestRoute>} />
          <Route path="/register" element={<GuestRoute><RegisterPage /></GuestRoute>} />

          <Route path="/" element={<ProtectedRoute><RootRedirect /></ProtectedRoute>} />

          {/* Customer.
              NOTE: /vendor/:id is the CUSTOMER-facing store page — not the vendor
              console — so it stays in the customer route family. The console lives
              at /vendor (no param) and is guarded in the vendor shell above. */}
          <Route path="/home"       element={<RoleRoute allow={['customer']}><HomePage /></RoleRoute>} />
          <Route path="/vendor/:id" element={<RoleRoute allow={['customer']}><VendorPage /></RoleRoute>} />
          <Route path="/errand"     element={<RoleRoute allow={['customer']}><ErrandPage /></RoleRoute>} />
          <Route path="/cart"       element={<RoleRoute allow={['customer']}><CartPage /></RoleRoute>} />
          <Route path="/checkout"   element={<RoleRoute allow={['customer']}><CheckoutPage /></RoleRoute>} />
          <Route path="/orders"     element={<RoleRoute allow={['customer']}><OrdersPage /></RoleRoute>} />
          <Route path="/orders/:id" element={<RoleRoute allow={['customer']}><OrderDetail /></RoleRoute>} />
          <Route path="/track/:id"  element={<RoleRoute allow={['customer']}><TrackingPage /></RoleRoute>} />
          <Route path="/favorites"  element={<RoleRoute allow={['customer']}><FavoritesPage /></RoleRoute>} />
          <Route path="/addresses"  element={<RoleRoute allow={['customer']}><AddressesPage /></RoleRoute>} />
          <Route path="/help"       element={<RoleRoute allow={['customer']}><CustomerSupportPage /></RoleRoute>} />
          <Route path="/help/faq"   element={<RoleRoute allow={['customer']}><CustomerFAQPage /></RoleRoute>} />
          <Route path="/about"      element={<RoleRoute allow={['customer']}><CustomerAboutPage /></RoleRoute>} />
          <Route path="/notifications" element={<RoleRoute allow={['customer']}><NotificationsPage /></RoleRoute>} />

          {/* Customer account hub. Rider/vendor account management has dedicated routes. */}
          <Route path="/profile"    element={<RoleRoute allow={['customer']}><ProfilePage /></RoleRoute>} />
          {/* Vendor application is a customer product action, not a cross-role utility. */}
          <Route path="/sell"       element={<RoleRoute allow={['customer']}><VendorOnboarding /></RoleRoute>} />

          {/* Rider */}
          <Route path="/rider"              element={<RoleRoute allow={['rider']}><RiderHome /></RoleRoute>} />
          <Route path="/rider/setup"        element={<RoleRoute allow={['rider']}><RiderProfilePage /></RoleRoute>} />
          <Route path="/rider/delivery/:id" element={<RoleRoute allow={['rider']}><RiderDelivery /></RoleRoute>} />
          <Route path="/rider/negotiate"    element={<RoleRoute allow={['rider']}><RiderNegotiate /></RoleRoute>} />
          <Route path="/rider/earnings"     element={<RoleRoute allow={['rider']}><RiderEarnings /></RoleRoute>} />

          <Route path="*" element={<Navigate to={token ? '/' : '/welcome'} replace />} />
        </Routes>
      </Suspense>

      {token && role === 'rider' && location.pathname !== '/rider/setup' && <RiderBottomNav />}
    </div>
  )
}

export default function App() {
  const token = useAuthStore((s) => s.token)

  useEffect(() => {
    if (token) {
      connectSocket(token)
      return () => disconnectSocket()
    }
  }, [token])

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <AppShell />
    </BrowserRouter>
  )
}
