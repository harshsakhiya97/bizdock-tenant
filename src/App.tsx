import { DrivePage } from '@/drive/DrivePage'
import { EmailPage } from '@/mail/EmailPage'
import { GoogleConnectPage } from '@/pages/GoogleConnect'
import { BrowserRouter, Navigate, Route, Routes, useParams } from 'react-router'
import { AuthProvider } from '@/auth/AuthProvider'
import { TenantProvider } from '@/tenant/TenantProvider'
import { RequireAuth } from '@/auth/RequireAuth'
import { BusinessesPage } from '@/businesses/BusinessesPage'
import { RequirePermission } from '@/auth/RequirePermission'
import { AppLayout } from '@/layout/AppLayout'
import { DashboardPage } from '@/pages/Dashboard'
import { LoginPage } from '@/pages/Login'
import { ShortLinkPage } from '@/pages/ShortLink'
import { ZoomConnectPage } from '@/pages/ZoomConnect'
import { MetaConnectPage } from '@/pages/MetaConnect'
import { PrivacyPage, SupportPage, TermsPage } from '@/pages/Legal'
import { ProfilePage } from '@/pages/Profile'
import { WhatsNewPage } from '@/pages/WhatsNew'
import { GitGraphPage } from '@/pages/GitGraph'
import { AccessControlPage } from '@/access/AccessControlPage'
import { FunnelsPage } from '@/funnels/FunnelsPage'
import { FunnelPage } from '@/funnels/FunnelPage'
import { WorkflowsPage } from '@/workflows/WorkflowsPage'
import { WorkflowPage } from '@/workflows/WorkflowPage'
import { LeadsPage } from '@/leads/LeadsPage'
import { FollowUpsPage } from '@/followups/FollowUpsPage'
import { MyDayPage } from '@/pages/MyDay'
import { LeadPage } from '@/leads/LeadPage'
import { BookingCalendarPage } from '@/bookings/BookingCalendarPage'
import { InvoicePage } from '@/bookings/InvoicePage'
import { InvoicesPage } from '@/bookings/InvoicesPage'
import { TeamReportPage } from '@/reports/TeamReportPage'
import { RevenuePage } from '@/mgmt/RevenuePage'
import { BatchPage } from '@/mgmt/BatchPage'
import { UpgradesPage } from '@/mgmt/UpgradesPage'
import { CoursePage as MgmtCoursePage } from '@/mgmt/CoursePage'
import { ExpiredPage } from '@/mgmt/ExpiredPage'
import { GrowthPage } from '@/mgmt/GrowthPage'
import { LeadsPage as MgmtLeadsPage } from '@/mgmt/LeadsPage'
import { FreePage } from '@/mgmt/FreePage'
import { MembershipPage } from '@/mgmt/MembershipPage'
import { ValuePage } from '@/mgmt/ValuePage'
import { FunnelReportPage } from '@/reports/FunnelReportPage'
import { InvoicePaymentsPage } from '@/bookings/InvoicePaymentsPage'
import { TagMangoLogsPage } from '@/integrations/TagMangoLogsPage'
import { TmPaymentsPage } from '@/tagmango/TmPaymentsPage'
import { TmPaymentRowsPage } from '@/tagmango/TmPaymentRowsPage'
import { PurchasesPage } from '@/tagmango/PurchasesPage'
import { TmInvoicePage } from '@/tagmango/TmInvoicePage'
import { ServerListSwitch } from '@/leads/ServerListPage'
import { CourseReportsPage } from '@/courses/CourseReportsPage'
import { CourseGroupPage } from '@/courses/CourseGroupPage'
import { CollectionsPage } from '@/finance/CollectionsPage'
import { LedgerPage } from '@/finance/LedgerPage'
import { ReconPage } from '@/finance/ReconPage'
import { ActivityLogPage } from '@/activity/ActivityLogPage'
import { InvoicePrint } from '@/invoices/InvoicePrint'
import { CustomersPage } from '@/leads/CustomersPage'
import { OrdersPage } from '@/orders/OrdersPage'
import { EnrolledCoursesPage } from '@/enrolled/EnrolledCoursesPage'
import { UpsellPage } from '@/enrolled/UpsellPage'
import { ExpensesPage } from '@/expenses/ExpensesPage'
import { MeetingsPage } from '@/meetings/MeetingsPage'
import { AiCallPage } from '@/aicalls/CallPage'
import { AiHistoryPage } from '@/aicalls/HistoryPage'
import { AiTemplatesPage } from '@/aicalls/TemplatesPage'
import { IntegrationsPage } from '@/integrations/IntegrationsPage'
import { WaTemplatesPage } from '@/integrations/WaTemplatesPage'
import { WaTemplateNewPage } from '@/integrations/WaTemplateNewPage'
import { WaLogsPage } from '@/integrations/WaLogsPage'
import { CampaignsPage } from '@/whatsapp/CampaignsPage'
import { CallyzerLogsPage } from '@/callyzer/CallyzerLogsPage'
import { PaymentsLogsPage } from '@/payments/PaymentsLogsPage'
import { CallyzerTeamPage } from '@/callyzer/CallyzerTeamPage'
import { CallyzerReportPage } from '@/callyzer/CallyzerReportPage'
import { MetaLogsPage } from '@/meta/MetaLogsPage'
import { GoogleLogsPage } from '@/google/GoogleLogsPage'
import { MastersPage } from '@/masters/MastersPage'
import { WidgetsPage } from '@/widgets/WidgetsPage'
import { BookingCalendarsPage } from '@/widgets/BookingCalendarsPage'
import { WebinarDateWidgetsPage } from '@/widgets/WebinarDateWidgetsPage'
import { EmbedPage } from '@/widgets/EmbedPage'
import { AttendancePage } from '@/attendance/AttendancePage'
import { HrSettingsPage } from '@/hr/HrSettingsPage'
import { HrStaffPage } from '@/hr/HrStaffPage'
import { HolidaysPage } from '@/hr/HolidaysPage'
import { AttendanceReportPage } from '@/hr/AttendanceReportPage'
import { SalarySlipPage } from '@/hr/SalarySlipPage'
import { LetterPage } from '@/hr/LetterPage'
import { TeamsPage } from '@/kra/TeamsPage'
import { TeamMembersPage } from '@/kra/TeamMembersPage'
import { PerformancePage } from '@/kra/PerformancePage'
import { TeamsRolesPage } from '@/kra/TeamsRolesPage'
import { KraSetupPage } from '@/kra/KraSetupPage'
import { TasksPage } from '@/kra/TasksPage'
import { ScorecardsPage } from '@/kra/ScorecardsPage'
import { RequestsPage } from '@/kra/RequestsPage'
import { TeamDashboardPage } from '@/kra/TeamDashboardPage'
import { LeavesPage } from '@/hr/LeavesPage'
import { SummaryPage } from '@/hr/SummaryPage'
import { SalaryPage } from '@/hr/SalaryPage'
import { ZoomWatchPage } from '@/pages/ZoomWatch'
import { ZoomJoinPage } from '@/pages/ZoomJoin'
import { APP_BASE } from '@/lib/base'

export default function App() {
  return (
    <TenantProvider>
      <AuthProvider>
        <BrowserRouter basename={APP_BASE.replace(/\/$/, '')}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            {/* short links made by workflows: <app>/<code> */}
            {/* widgets embedded on other sites (no login): <app>/embed/<code> */}
            <Route path="/embed/:code" element={<EmbedPage />} />
            <Route path="/zoom-connect" element={<ZoomConnectPage />} />
            <Route path="/google-connect" element={<GoogleConnectPage />} />
            <Route path="/meta-connect" element={<MetaConnectPage />} />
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
              <Route path="/tm-invoice/:id" element={<TmInvoicePage />} />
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
                <Route path="/leads" element={<RequirePermission area="leads"><ServerListSwitch mode="enquiries" fallback={<LeadsPage key="leads" />} /></RequirePermission>} />
                <Route path="/leads/:id" element={<RequirePermission area="leads"><LeadPage /></RequirePermission>} />
                <Route path="/customers" element={<RequirePermission area="leads"><ServerListSwitch mode="students" fallback={<CustomersPage />} /></RequirePermission>} />
                <Route path="/customers/:id" element={<RequirePermission area="leads"><LeadPage /></RequirePermission>} />
                <Route path="/invoices" element={<RequirePermission module="bookings"><InvoicesPage /></RequirePermission>} />
                <Route path="/reports/team" element={<RequirePermission module="team_report"><TeamReportPage /></RequirePermission>} />
                <Route path="/mgmt/revenue" element={<RequirePermission module="mgmt_reports"><RevenuePage /></RequirePermission>} />
                <Route path="/mgmt/bootcamp" element={<RequirePermission module="mgmt_reports"><BatchPage key="bootcamp" prog="bootcamp" title="Coach Bootcamp" what="the Bootcamp" subtitle="Parenting & Life Coach Bootcamp, batch by batch: who is new, who continued, who left, and who went on to Coach, Diamond or Lifetime." /></RequirePermission>} />
                <Route path="/mgmt/ashtlaxmi" element={<RequirePermission module="mgmt_reports"><BatchPage key="ashtlaxmi" prog="ashtlaxmi" title="AshtLaxmi Challenge" what="AshtLaxmi" subtitle="AshtLaxmi Manifestation Challenge, Batch 1 to 5 and then 28-Days month by month: who is new, who continued, who left." /></RequirePermission>} />
                <Route path="/mgmt/upgrades" element={<RequirePermission module="mgmt_reports"><UpgradesPage /></RequirePermission>} />
                <Route path="/mgmt/free" element={<RequirePermission module="mgmt_reports"><FreePage /></RequirePermission>} />
                <Route path="/mgmt/vip" element={<RequirePermission module="mgmt_reports"><MembershipPage key="vip" mkey="vip" title="Happy Parenting VIP" subtitle="Happy Parenting Club VIP members: paid or free, where they came from, and who went on to Diamond, Master or Lifetime." /></RequirePermission>} />
                <Route path="/mgmt/diamond" element={<RequirePermission module="mgmt_reports"><MembershipPage key="diamond" mkey="diamond" title="Diamond Membership" subtitle="Diamond members: payments and EMIs, where they came from, and who went on to Master or Lifetime." /></RequirePermission>} />
                <Route path="/mgmt/value" element={<RequirePermission module="mgmt_reports"><ValuePage /></RequirePermission>} />
                <Route path="/mgmt/course" element={<RequirePermission module="mgmt_reports"><MgmtCoursePage /></RequirePermission>} />
                <Route path="/mgmt/expired" element={<RequirePermission module="mgmt_reports"><ExpiredPage /></RequirePermission>} />
                <Route path="/mgmt/growth" element={<RequirePermission module="mgmt_reports"><GrowthPage /></RequirePermission>} />
                <Route path="/mgmt/leads" element={<RequirePermission module="mgmt_reports"><MgmtLeadsPage /></RequirePermission>} />
                <Route path="/reports/funnel" element={<RequirePermission module="funnel_report"><FunnelReportPage /></RequirePermission>} />
                <Route path="/invoice-payments" element={<RequirePermission module="bookings"><InvoicePaymentsPage /></RequirePermission>} />
                <Route path="/integrations/tagmango/logs" element={<RequirePermission module="settings" action="edit"><TagMangoLogsPage /></RequirePermission>} />
                <Route path="/tm-payments" element={<RequirePermission area="leads"><TmPaymentsPage /></RequirePermission>} />
                <Route path="/tm-payment-rows" element={<RequirePermission area="leads"><TmPaymentRowsPage /></RequirePermission>} />
                <Route path="/all-purchases" element={<RequirePermission area="leads"><PurchasesPage /></RequirePermission>} />
                <Route path="/course-reports" element={<RequirePermission area="leads"><CourseReportsPage /></RequirePermission>} />
                <Route path="/major-courses/:group" element={<RequirePermission area="leads"><CourseGroupPage /></RequirePermission>} />
                <Route path="/collections" element={<RequirePermission module="collections"><CollectionsPage /></RequirePermission>} />
                <Route path="/ledger" element={<RequirePermission module="ledger"><LedgerPage /></RequirePermission>} />
                <Route path="/bank-reconciliation" element={<RequirePermission module="bank_recon"><ReconPage /></RequirePermission>} />
                <Route path="/activity-log" element={<RequirePermission module="activity_log"><ActivityLogPage /></RequirePermission>} />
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
                <Route path="/drive" element={<RequirePermission module="drive" supportFirst><DrivePage /></RequirePermission>} />
                <Route path="/email/*" element={<RequirePermission module="email" supportFirst><EmailPage /></RequirePermission>} />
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
                <Route path="/team" element={<Navigate to="/access-control" replace />} />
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
