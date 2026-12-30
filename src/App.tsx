import { Suspense, lazy, type ComponentType } from 'react'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router'
import { AuthProvider } from '@/auth/AuthProvider'
import { TenantProvider } from '@/tenant/TenantProvider'
import { RequireAuth } from '@/auth/RequireAuth'
import { RequirePermission } from '@/auth/RequirePermission'
import { AppLayout } from '@/layout/AppLayout'
import { LoginPage } from '@/pages/Login'
import { APP_BASE } from '@/lib/base'

/** each page is its own file, loaded when it's first opened (the main file stays small: faster first load and deploys) */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function page<M extends Record<string, any>>(load: () => Promise<M>, name: keyof M) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return lazy(async () => ({ default: (await load())[name] as ComponentType<any> }))
}
const BusinessesPage = page(() => import('@/businesses/BusinessesPage'), 'BusinessesPage')
const DashboardPage = page(() => import('@/pages/Dashboard'), 'DashboardPage')
const ShortLinkPage = page(() => import('@/pages/ShortLink'), 'ShortLinkPage')
const ZoomConnectPage = page(() => import('@/pages/ZoomConnect'), 'ZoomConnectPage')
const MetaConnectPage = page(() => import('@/pages/MetaConnect'), 'MetaConnectPage')
const GoogleConnectPage = page(() => import('@/pages/GoogleConnect'), 'GoogleConnectPage')
const DrivePage = page(() => import('@/drive/DrivePage'), 'DrivePage')
const PrivacyPage = page(() => import('@/pages/Legal'), 'PrivacyPage')
const SupportPage = page(() => import('@/pages/Legal'), 'SupportPage')
const TermsPage = page(() => import('@/pages/Legal'), 'TermsPage')
const ProfilePage = page(() => import('@/pages/Profile'), 'ProfilePage')
const WhatsNewPage = page(() => import('@/pages/WhatsNew'), 'WhatsNewPage')
const GitGraphPage = page(() => import('@/pages/GitGraph'), 'GitGraphPage')
const AccessControlPage = page(() => import('@/access/AccessControlPage'), 'AccessControlPage')
const FunnelsPage = page(() => import('@/funnels/FunnelsPage'), 'FunnelsPage')
const FunnelPage = page(() => import('@/funnels/FunnelPage'), 'FunnelPage')
const WorkflowsPage = page(() => import('@/workflows/WorkflowsPage'), 'WorkflowsPage')
const WorkflowPage = page(() => import('@/workflows/WorkflowPage'), 'WorkflowPage')
const LeadsPage = page(() => import('@/leads/LeadsPage'), 'LeadsPage')
const FollowUpsPage = page(() => import('@/followups/FollowUpsPage'), 'FollowUpsPage')
const MyDayPage = page(() => import('@/pages/MyDay'), 'MyDayPage')
const LeadPage = page(() => import('@/leads/LeadPage'), 'LeadPage')
const BookingCalendarPage = page(() => import('@/bookings/BookingCalendarPage'), 'BookingCalendarPage')
const InvoicePage = page(() => import('@/bookings/InvoicePage'), 'InvoicePage')
const InvoicesPage = page(() => import('@/bookings/InvoicesPage'), 'InvoicesPage')
const TeamReportPage = page(() => import('@/reports/TeamReportPage'), 'TeamReportPage')
const FunnelReportPage = page(() => import('@/reports/FunnelReportPage'), 'FunnelReportPage')
const CeoReportPage = page(() => import('@/reports/CeoReportPage'), 'CeoReportPage')
const InvoicePaymentsPage = page(() => import('@/bookings/InvoicePaymentsPage'), 'InvoicePaymentsPage')
const InvoicePrint = page(() => import('@/invoices/InvoicePrint'), 'InvoicePrint')
const CustomersPage = page(() => import('@/leads/CustomersPage'), 'CustomersPage')
const ClosedDealsPage = page(() => import('@/deals/ClosedDealsPage'), 'ClosedDealsPage')
const PaymentApprovalsPage = page(() => import('@/deals/PaymentApprovalsPage'), 'PaymentApprovalsPage')
const CreatorsPage = page(() => import('@/creators/CreatorsPage'), 'CreatorsPage')
const CreatorRatesPage = page(() => import('@/ono/OnoPages'), 'CreatorRatesPage')
const CategoryRatesPage = page(() => import('@/ono/OnoPages'), 'CategoryRatesPage')
const CreatorsDataPage = page(() => import('@/ono/OnoPages'), 'CreatorsDataPage')
const PublicBrandsPage = page(() => import('@/ono/OnoPages'), 'PublicBrandsPage')
const ListeningPage = page(() => import('@/ono/OnoPages'), 'ListeningPage')
const RosterPage = page(() => import('@/creators/RosterPage'), 'RosterPage')
const CreatorDealsPage = page(() => import('@/creators/CreatorDealsPage'), 'CreatorDealsPage')
const ErpEnquiryPage = page(() => import('@/erp/ErpListPage'), 'ErpEnquiryPage')
const ErpStudentPage = page(() => import('@/erp/ErpListPage'), 'ErpStudentPage')
const OrdersPage = page(() => import('@/orders/OrdersPage'), 'OrdersPage')
const EnrolledCoursesPage = page(() => import('@/enrolled/EnrolledCoursesPage'), 'EnrolledCoursesPage')
const UpsellPage = page(() => import('@/enrolled/UpsellPage'), 'UpsellPage')
const ExpensesPage = page(() => import('@/expenses/ExpensesPage'), 'ExpensesPage')
const MeetingsPage = page(() => import('@/meetings/MeetingsPage'), 'MeetingsPage')
const AiCallPage = page(() => import('@/aicalls/CallPage'), 'AiCallPage')
const AiHistoryPage = page(() => import('@/aicalls/HistoryPage'), 'AiHistoryPage')
const AiTemplatesPage = page(() => import('@/aicalls/TemplatesPage'), 'AiTemplatesPage')
const IntegrationsPage = page(() => import('@/integrations/IntegrationsPage'), 'IntegrationsPage')
const WaTemplatesPage = page(() => import('@/integrations/WaTemplatesPage'), 'WaTemplatesPage')
const WaVideosPage = page(() => import('@/integrations/WaVideosPage'), 'WaVideosPage')
const WaTemplateNewPage = page(() => import('@/integrations/WaTemplateNewPage'), 'WaTemplateNewPage')
const WaLogsPage = page(() => import('@/integrations/WaLogsPage'), 'WaLogsPage')
const CampaignsPage = page(() => import('@/whatsapp/CampaignsPage'), 'CampaignsPage')
const CallyzerLogsPage = page(() => import('@/callyzer/CallyzerLogsPage'), 'CallyzerLogsPage')
const PaymentsLogsPage = page(() => import('@/payments/PaymentsLogsPage'), 'PaymentsLogsPage')
const CallyzerTeamPage = page(() => import('@/callyzer/CallyzerTeamPage'), 'CallyzerTeamPage')
const CallyzerReportPage = page(() => import('@/callyzer/CallyzerReportPage'), 'CallyzerReportPage')
const MetaLogsPage = page(() => import('@/meta/MetaLogsPage'), 'MetaLogsPage')
const GoogleLogsPage = page(() => import('@/google/GoogleLogsPage'), 'GoogleLogsPage')
const MastersPage = page(() => import('@/masters/MastersPage'), 'MastersPage')
const WidgetsPage = page(() => import('@/widgets/WidgetsPage'), 'WidgetsPage')
const BookingCalendarsPage = page(() => import('@/widgets/BookingCalendarsPage'), 'BookingCalendarsPage')
const WebinarDateWidgetsPage = page(() => import('@/widgets/WebinarDateWidgetsPage'), 'WebinarDateWidgetsPage')
const EmbedPage = page(() => import('@/widgets/EmbedPage'), 'EmbedPage')
const AttendancePage = page(() => import('@/attendance/AttendancePage'), 'AttendancePage')
const HrSettingsPage = page(() => import('@/hr/HrSettingsPage'), 'HrSettingsPage')
const HrStaffPage = page(() => import('@/hr/HrStaffPage'), 'HrStaffPage')
const HolidaysPage = page(() => import('@/hr/HolidaysPage'), 'HolidaysPage')
const LeavesPage = page(() => import('@/hr/LeavesPage'), 'LeavesPage')
const SummaryPage = page(() => import('@/hr/SummaryPage'), 'SummaryPage')
const SalaryPage = page(() => import('@/hr/SalaryPage'), 'SalaryPage')
const TeamDashboardPage = page(() => import('@/kra/TeamDashboardPage'), 'TeamDashboardPage')
const TasksPage = page(() => import('@/kra/TasksPage'), 'TasksPage')
const RequestsPage = page(() => import('@/kra/RequestsPage'), 'RequestsPage')
const ScorecardsPage = page(() => import('@/kra/ScorecardsPage'), 'ScorecardsPage')
const KraSetupPage = page(() => import('@/kra/KraSetupPage'), 'KraSetupPage')
const TeamsPage = page(() => import('@/kra/TeamsPage'), 'TeamsPage')
const TeamsRolesPage = page(() => import('@/kra/TeamsRolesPage'), 'TeamsRolesPage')
const TeamMembersPage = page(() => import('@/kra/TeamMembersPage'), 'TeamMembersPage')
const PerformancePage = page(() => import('@/kra/PerformancePage'), 'PerformancePage')
const AttendanceReportPage = page(() => import('@/hr/AttendanceReportPage'), 'AttendanceReportPage')
const SalarySlipPage = page(() => import('@/hr/SalarySlipPage'), 'SalarySlipPage')
const LetterPage = page(() => import('@/hr/LetterPage'), 'LetterPage')
const ZoomWatchPage = page(() => import('@/pages/ZoomWatch'), 'ZoomWatchPage')
const ZoomJoinPage = page(() => import('@/pages/ZoomJoin'), 'ZoomJoinPage')

export default function App() {
  return (
    <TenantProvider>
      <AuthProvider>
        <BrowserRouter basename={APP_BASE.replace(/\/$/, '')}>
          <Suspense fallback={<div className="page-loading">Loading…</div>}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            {/* short links made by workflows: <app>/<code> */}
            {/* widgets embedded on other sites (no login): <app>/embed/<code> */}
            <Route path="/embed/:code" element={<EmbedPage />} />
            <Route path="/zoom-connect" element={<ZoomConnectPage />} />
            <Route path="/meta-connect" element={<MetaConnectPage />} />
            <Route path="/google-connect" element={<GoogleConnectPage />} />
            <Route path="/privacy-policy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/support" element={<SupportPage />} />
            {/* a Zoom meeting's recording, for anyone with the link: <app>/zoom/<meeting-id> */}
            <Route path="/zoom/:id" element={<ZoomWatchPage />} />
            <Route path="/join/:id" element={<ZoomJoinPage />} />
            <Route path="/:code" element={<ShortLinkPage />} />
            <Route element={<RequireAuth />}>
              <Route path="/hr/salary/:id/slip" element={<RequirePermission module="hr" action="salary"><SalarySlipPage /></RequirePermission>} />
              <Route path="/hr/letter/:memberId/:kind" element={<RequirePermission module="hr" action="staff"><LetterPage /></RequirePermission>} />
              <Route
                path="/invoices/:id/print"
                element={
                  <RequirePermission module="bookings">
                    <InvoicePrint />
                  </RequirePermission>
                }
              />
              <Route
                path="/bookings/:id/invoice"
                element={
                  <RequirePermission module="bookings">
                    <InvoicePage />
                  </RequirePermission>
                }
              />
              <Route element={<AppLayout />}>
                <Route path="/my-day" element={<MyDayPage />} />
                <Route path="/dashboard" element={<RequirePermission area="dashboards"><DashboardPage /></RequirePermission>} />
                <Route
                  path="/businesses"
                  element={
                    <RequirePermission module="businesses">
                      <BusinessesPage />
                    </RequirePermission>
                  }
                />
                <Route path="/leads" element={<RequirePermission area="leads"><LeadsPage key="leads" /></RequirePermission>} />
                <Route path="/leads/:id" element={<RequirePermission area="leads"><LeadPage /></RequirePermission>} />
                <Route path="/customers" element={<RequirePermission area="leads"><CustomersPage /></RequirePermission>} />
                <Route path="/closed-deals" element={<RequirePermission module="bookings"><ClosedDealsPage /></RequirePermission>} />
                <Route path="/payment-approvals" element={<RequirePermission module="deal_payments" action="approve"><PaymentApprovalsPage /></RequirePermission>} />
                <Route path="/creators" element={<RequirePermission module="creators"><CreatorsPage /></RequirePermission>} />
                <Route path="/creator-roster" element={<RequirePermission module="creators"><RosterPage /></RequirePermission>} />
                <Route path="/creator-deals" element={<RequirePermission module="creators"><CreatorDealsPage /></RequirePermission>} />
                <Route path="/creator-rates" element={<RequirePermission module="creator_rates"><CreatorRatesPage /></RequirePermission>} />
                <Route path="/category-rates" element={<RequirePermission module="category_rates"><CategoryRatesPage /></RequirePermission>} />
                <Route path="/creators-data" element={<RequirePermission module="creators_data"><CreatorsDataPage /></RequirePermission>} />
                <Route path="/public-brands" element={<RequirePermission module="public_brands"><PublicBrandsPage /></RequirePermission>} />
                <Route path="/listening" element={<RequirePermission module="listening"><ListeningPage /></RequirePermission>} />
                <Route path="/erp/enquiries" element={<RequirePermission area="leads"><ErpEnquiryPage /></RequirePermission>} />
                <Route path="/erp/students" element={<RequirePermission area="leads"><ErpStudentPage /></RequirePermission>} />
                <Route path="/customers/:id" element={<RequirePermission area="leads"><LeadPage /></RequirePermission>} />
                <Route path="/invoices" element={<RequirePermission module="bookings"><InvoicesPage /></RequirePermission>} />
                <Route path="/reports/team" element={<RequirePermission module="team_report"><TeamReportPage /></RequirePermission>} />
                <Route path="/reports/funnel" element={<RequirePermission module="funnel_report"><FunnelReportPage /></RequirePermission>} />
                <Route path="/reports/ceo" element={<RequirePermission module="ceo_report"><CeoReportPage /></RequirePermission>} />
                <Route path="/invoice-payments" element={<RequirePermission module="bookings"><InvoicePaymentsPage /></RequirePermission>} />
                <Route path="/invoices/:id" element={<InvoiceRedirect />} />
                <Route path="/orders" element={<RequirePermission module="orders"><OrdersPage key="orders" /></RequirePermission>} />
                <Route path="/booking-list" element={<RequirePermission module="booking_list"><OrdersPage key="bookings" bookings /></RequirePermission>} />
                <Route path="/enrolled-courses" element={<RequirePermission area="leads"><EnrolledCoursesPage /></RequirePermission>} />
                <Route path="/upsell" element={<RequirePermission area="leads"><UpsellPage /></RequirePermission>} />
                <Route path="/expenses" element={<RequirePermission module="expenses"><ExpensesPage /></RequirePermission>} />
                <Route path="/follow-ups" element={<RequirePermission area="leads"><FollowUpsPage /></RequirePermission>} />
                <Route
                  path="/bookings"
                  element={
                    <RequirePermission module="bookings">
                      <BookingCalendarPage />
                    </RequirePermission>
                  }
                />
                <Route path="/meetings" element={<RequirePermission module="calendar"><MeetingsPage /></RequirePermission>} />
                <Route path="/drive" element={<RequirePermission module="drive" orModule="settings" orAction="edit"><DrivePage /></RequirePermission>} />
                <Route path="/attendance" element={<RequirePermission area="attendance"><AttendancePage /></RequirePermission>} />
                <Route path="/hr/holidays" element={<RequirePermission module="hr" action="holidays_view"><HolidaysPage /></RequirePermission>} />
                <Route path="/hr/leaves" element={<RequirePermission module="hr" action="leaves_view"><LeavesPage /></RequirePermission>} />
                <Route path="/hr/summary" element={<RequirePermission module="hr" action="summary"><SummaryPage /></RequirePermission>} />
                <Route path="/hr/attendance-report" element={<RequirePermission module="hr" action="attendance_report"><AttendanceReportPage /></RequirePermission>} />
                <Route path="/hr/salary" element={<RequirePermission module="hr" action="salary"><SalaryPage /></RequirePermission>} />
                <Route path="/hr/staff" element={<RequirePermission module="hr" action="staff"><HrStaffPage /></RequirePermission>} />
                <Route path="/hr/settings" element={<RequirePermission module="hr" action="settings"><HrSettingsPage /></RequirePermission>} />
                <Route path="/team-dashboard" element={<TeamDashboardPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/requests" element={<RequestsPage />} />
                <Route path="/scorecards" element={<ScorecardsPage />} />
                <Route path="/kra-setup" element={<KraSetupPage />} />
                <Route path="/teams" element={<TeamsPage />} />
                <Route path="/teams-roles" element={<TeamsRolesPage />} />
                <Route path="/team-members" element={<TeamMembersPage />} />
                <Route path="/performance" element={<PerformancePage />} />
                <Route
                  path="/funnels"
                  element={
                    <RequirePermission module="funnels">
                      <FunnelsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/funnels/:id"
                  element={
                    <RequirePermission module="funnels">
                      <FunnelPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/workflows"
                  element={
                    <RequirePermission module="workflows">
                      <WorkflowsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/workflows/:id"
                  element={
                    <RequirePermission module="workflows">
                      <WorkflowPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/payments/logs"
                  element={
                    <RequirePermission module="payments">
                      <PaymentsLogsPage />
                    </RequirePermission>
                  }
                />
                <Route path="/payments" element={<Navigate to="/payments/logs" replace />} />
                <Route
                  path="/callyzer/logs"
                  element={
                    <RequirePermission module="call_logs" orModule="settings" orAction="edit">
                      <CallyzerLogsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/callyzer/team"
                  element={
                    <RequirePermission module="call_logs" orModule="settings" orAction="edit">
                      <CallyzerTeamPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/callyzer/report"
                  element={
                    <RequirePermission module="call_logs" orModule="settings" orAction="edit">
                      <CallyzerReportPage />
                    </RequirePermission>
                  }
                />
                <Route path="/integrations/callyzer/logs" element={<Navigate to="/callyzer/logs" replace />} />
                <Route
                  path="/integrations/google-ads/logs"
                  element={
                    <RequirePermission module="settings" action="edit">
                      <GoogleLogsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/integrations/facebook-ads/logs"
                  element={
                    <RequirePermission module="settings" action="edit">
                      <MetaLogsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/integrations"
                  element={
                    <RequirePermission module="settings" action="edit">
                      <IntegrationsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/whatsapp/chats"
                  element={
                    <RequirePermission area="whatsapp">
                      <WaLogsPage view="chats" />
                    </RequirePermission>
                  }
                />
                <Route path="/ai-calling/call" element={<RequirePermission module="ai_calling"><AiCallPage /></RequirePermission>} />
                <Route path="/ai-calling/logs" element={<RequirePermission area="ai_calls"><AiHistoryPage /></RequirePermission>} />
                <Route path="/ai-calling/templates" element={<RequirePermission module="ai_calling" orModule="ai_calling" orAction="templates"><AiTemplatesPage /></RequirePermission>} />
                <Route path="/ai-calling" element={<Navigate to="/ai-calling/call" replace />} />
                <Route
                  path="/whatsapp/logs"
                  element={
                    <RequirePermission area="whatsapp">
                      <WaLogsPage view="logs" />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/whatsapp/campaigns"
                  element={
                    <RequirePermission module="whatsapp" action="campaign">
                      <CampaignsPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/whatsapp/templates"
                  element={
                    <RequirePermission module="whatsapp" action="templates" orModule="whatsapp" orAction="campaign">
                      <WaTemplatesPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/whatsapp/videos"
                  element={
                    <RequirePermission module="whatsapp" action="templates">
                      <WaVideosPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/whatsapp/templates/new"
                  element={
                    <RequirePermission module="whatsapp" action="templates">
                      <WaTemplateNewPage />
                    </RequirePermission>
                  }
                />
                <Route path="/integrations/whatsapp/logs" element={<Navigate to="/whatsapp/logs" replace />} />
                <Route path="/integrations/whatsapp/templates" element={<Navigate to="/whatsapp/templates" replace />} />
                <Route path="/integrations/whatsapp/templates/new" element={<Navigate to="/whatsapp/templates/new" replace />} />
                <Route path="/team" element={<Navigate to="/team-members" replace />} />
                <Route
                  path="/access-control"
                  element={
                    <RequirePermission module="team" orModule="access" orAction="edit">
                      <AccessControlPage />
                    </RequirePermission>
                  }
                />
                <Route
                  path="/masters"
                  element={
                    <RequirePermission module="masters" action="edit">
                      <MastersPage />
                    </RequirePermission>
                  }
                />
                <Route path="/widgets" element={<RequirePermission module="widgets"><WidgetsPage /></RequirePermission>} />
                <Route path="/widgets/booking-calendar/:id?" element={<RequirePermission module="widgets"><BookingCalendarsPage /></RequirePermission>} />
                <Route path="/widgets/webinar-date/:id?" element={<RequirePermission module="widgets"><WebinarDateWidgetsPage /></RequirePermission>} />
                <Route path="/profile" element={<ProfilePage />} />
                <Route path="/whats-new" element={<WhatsNewPage />} />
                <Route path="/whats-new/git" element={<GitGraphPage />} />
              </Route>
            </Route>
            <Route path="*" element={<Navigate to="/my-day" replace />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </AuthProvider>
    </TenantProvider>
  )
}

/** old invoice page links → the Invoices list with that invoice's side panel open */
function InvoiceRedirect() {
  const { id = '' } = useParams()
  return <Navigate to={`/invoices?open=${id}`} replace />
}
