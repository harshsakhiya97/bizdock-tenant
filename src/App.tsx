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
import { GoogleConnectPage } from '@/pages/GoogleConnect'
import { DrivePage } from '@/drive/DrivePage'
import { EmailPage } from '@/mail/EmailPage'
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
import { CourseGroupPage } from '@/courses/CourseGroupPage'
import { CourseReportsPage } from '@/courses/CourseReportsPage'
import { MogPage, SampannPage } from '@/mgmt/SampannPage'
import { ExpiredPage } from '@/mgmt/ExpiredPage'
import { ProductPageByTm } from '@/mgmt/ProductPage'
import { CoursePage, ReportBack } from '@/mgmt/CoursePage'
import { CourseMenuPage } from '@/mgmt/courseMenus'
import { SocialRoute } from '@/mgmt/SocialPage'
import { PostCalendarPage } from '@/socialposts/PostCalendarPage'
import { SocialConnectPage } from '@/pages/SocialConnect'
import { ConnectPage } from '@/pages/ConnectPage'
import { LeadsPage as MgmtLeadsPage } from '@/mgmt/LeadsPage'
import { AadhyaaShaktiPage, AdvancedPage, DarkMeditationPage, OtherCoursesPage } from '@/mgmt/OtherCoursesPage'
import { GrowthPage } from '@/mgmt/GrowthPage'
import { MaaPage } from '@/mgmt/MaaPage'
import { IcPage } from '@/mgmt/IcPage'
import { ServicesPage } from '@/courses/ServicesPage'
import { ServiceDetailPage } from '@/courses/ServiceDetailPage'
import { CoursesCatalogPage } from '@/courses/CoursesCatalogPage'
import { CourseEditorPage } from '@/courses/CourseEditorPage'
import { SubscriptionsPage } from '@/subscriptions/SubscriptionsPage'
import { AccessReviewPage } from '@/subscriptions/AccessReviewPage'
import { BookingCalendarPage } from '@/bookings/BookingCalendarPage'
import { InvoicePage } from '@/bookings/InvoicePage'
import { InvoicesPage } from '@/bookings/InvoicesPage'
import { TeamReportPage } from '@/reports/TeamReportPage'
import { FunnelReportPage } from '@/reports/FunnelReportPage'
import { InvoicePaymentsPage } from '@/bookings/InvoicePaymentsPage'
import { InvoicePrint } from '@/invoices/InvoicePrint'
import { CustomersPage } from '@/leads/CustomersPage'
import { OrdersPage } from '@/orders/OrdersPage'
import { EnrolledCoursesPage } from '@/enrolled/EnrolledCoursesPage'
import { UpsellPage } from '@/enrolled/UpsellPage'
import { ExpensesPage } from '@/expenses/ExpensesPage'
import { GstPage } from '@/gst/GstPage'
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
import { AttendanceReportPage } from '@/hr/AttendanceReportPage'
import { HrStaffPage } from '@/hr/HrStaffPage'
import { HolidaysPage } from '@/hr/HolidaysPage'
import { LeavesPage } from '@/hr/LeavesPage'
import { SummaryPage } from '@/hr/SummaryPage'
import { SalaryPage } from '@/hr/SalaryPage'
import { SalarySlipPage } from '@/hr/SalarySlipPage'
import { LetterPage } from '@/hr/LetterPage'
import { ZoomWatchPage } from '@/pages/ZoomWatch'
import { ServerListSwitch, InnerCirclePage } from '@/leads/ServerListPage'
import { TagMangoLogsPage } from './integrations/TagMangoLogsPage'
import { TeamsPage } from '@/kra/TeamsPage'
import { TeamMembersPage } from '@/kra/TeamMembersPage'
import { PerformancePage } from '@/kra/PerformancePage'
import { TmPaymentsPage } from '@/tagmango/TmPaymentsPage'
import { TmInvoicePage } from '@/tagmango/TmInvoicePage'
import { TmPaymentRowsPage } from '@/tagmango/TmPaymentRowsPage'
import { PurchasesPage } from '@/tagmango/PurchasesPage'
import { AffiliateLinksPage } from '@/affiliates/AffiliateLinksPage'
import { TeamsRolesPage } from '@/kra/TeamsRolesPage'
import { KraSetupPage } from '@/kra/KraSetupPage'
import { TasksPage } from '@/kra/TasksPage'
import { VeDashboardPage } from '@/videoedit/VeDashboardPage'
import { VeVideosPage } from '@/videoedit/VeVideosPage'
import { VePendingPage } from '@/videoedit/VePendingPage'
import { VeManagementPage } from '@/videoedit/VeManagementPage'
import { VeSettingsPage } from '@/videoedit/VeSettingsPage'
import { ScorecardsPage } from '@/kra/ScorecardsPage'
import { RequestsPage } from '@/kra/RequestsPage'
import { TeamDashboardPage } from '@/kra/TeamDashboardPage'
import { APP_BASE } from '@/lib/base'
import { ZoomJoinPage } from '@/pages/ZoomJoin'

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
            <Route path="/social-connect" element={<SocialConnectPage />} />
            <Route path="/meta-connect" element={<MetaConnectPage />} />
            <Route path="/privacy-policy" element={<PrivacyPage />} />
            <Route path="/terms" element={<TermsPage />} />
            <Route path="/support" element={<SupportPage />} />
            {/* a Zoom meeting's recording, for anyone with the link: <app>/zoom/<meeting-id> */}
            <Route path="/zoom/:id" element={<ZoomWatchPage />} />
            <Route path="/join/:id" element={<ZoomJoinPage />} />
            {/* Social media: the account owner connects their own YouTube / Facebook (no login): <app>/connect/<token> */}
            <Route path="/connect/:token" element={<ConnectPage />} />
            <Route path="/:code" element={<ShortLinkPage />} />
            <Route element={<RequireAuth />}>
              <Route
                path="/invoices/:id/print"
                element={
                  <RequirePermission module="bookings">
                    <InvoicePrint />
                  </RequirePermission>
                }
              />
              <Route path="/tm-invoice/:id" element={<TmInvoicePage />} />
              <Route path="/hr/salary/:id/slip" element={<RequirePermission module="hr" action="salary"><SalarySlipPage /></RequirePermission>} />
              <Route path="/hr/letter/:memberId/:kind" element={<RequirePermission module="hr" action="staff"><LetterPage /></RequirePermission>} />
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
                <Route path="/access-review" element={<AccessReviewPage />} />
                <Route path="/subscriptions" element={<RequirePermission area="leads"><SubscriptionsPage /></RequirePermission>} />
                <Route path="/services" element={<RequirePermission area="leads"><ServicesPage /></RequirePermission>} />
                <Route path="/services/:id" element={<RequirePermission area="leads"><ServiceDetailPage /></RequirePermission>} />
                <Route path="/courses" element={<RequirePermission area="leads"><CoursesCatalogPage /></RequirePermission>} />
                <Route path="/courses/:id" element={<RequirePermission area="leads"><CourseEditorPage /></RequirePermission>} />
                <Route path="/course-reports" element={<RequirePermission area="leads"><CourseReportsPage /></RequirePermission>} />
                <Route path="/mgmt/sampann-sadhana" element={<RequirePermission module="mgmt_reports"><SampannPage /></RequirePermission>} />
                <Route path="/mgmt/method" element={<RequirePermission module="mgmt_reports"><ProductPageByTm tm="6aa24faab7f628c4ef637506" title="Manifest Anything Method" /></RequirePermission>} />
                <Route path="/mgmt/academy" element={<RequirePermission module="mgmt_reports"><MaaPage /></RequirePermission>} />
                <Route path="/mgmt/inner-circle" element={<RequirePermission module="mgmt_reports"><IcPage /></RequirePermission>} />
                <Route path="/mgmt/expired" element={<RequirePermission module="mgmt_reports"><ExpiredPage /></RequirePermission>} />
                <Route path="/mgmt/magic-of-gratitude" element={<RequirePermission module="mgmt_reports"><ReportBack to="/mgmt/other-courses" label="Other courses" /><MogPage /></RequirePermission>} />
                <Route path="/mgmt/dark-meditation" element={<RequirePermission module="mgmt_reports"><ReportBack to="/mgmt/other-courses" label="Other courses" /><DarkMeditationPage /></RequirePermission>} />
                <Route path="/mgmt/aadhyaa-shakti" element={<RequirePermission module="mgmt_reports"><ReportBack to="/mgmt/other-courses" label="Other courses" /><AadhyaaShaktiPage /></RequirePermission>} />
                <Route path="/mgmt/advanced-courses" element={<RequirePermission module="mgmt_reports"><AdvancedPage /></RequirePermission>} />
                <Route path="/mgmt/leads" element={<RequirePermission module="mgmt_reports"><MgmtLeadsPage /></RequirePermission>} />
                {/* one page for every platform tab (/social, /social/youtube …): switching tabs keeps what is loaded */}
                <Route path="/social/:platform?" element={<RequirePermission module="social_media"><SocialRoute /></RequirePermission>} />
                <Route path="/social-posts" element={<RequirePermission module="social_posts" orModule="social_posts" orAction="edit"><PostCalendarPage /></RequirePermission>} />
                <Route path="/mgmt/social" element={<Navigate to="/social" replace />} />
                <Route path="/mgmt/course" element={<RequirePermission module="mgmt_reports"><CoursePage /></RequirePermission>} />
                <Route path="/mgmt/advance/:slug?" element={<RequirePermission module="mgmt_reports"><CourseMenuPage group="advance" /></RequirePermission>} />
                <Route path="/mgmt/prime/:slug?" element={<RequirePermission module="mgmt_reports"><CourseMenuPage group="prime" /></RequirePermission>} />
                <Route path="/mgmt/other-courses" element={<RequirePermission module="mgmt_reports"><OtherCoursesPage /></RequirePermission>} />
                <Route path="/mgmt/vision-board-2027" element={<RequirePermission module="mgmt_reports"><ReportBack to="/mgmt/other-courses" label="Other courses" /><ProductPageByTm tm="6afbf0c68f63f600c9a43050" title="Vision Board" label="Vision Board 2027" prev={{ tm: '69423e18a4446e7bbb493e8d', label: 'Vision Board 2026' }} /></RequirePermission>} />
                <Route path="/mgmt/growth" element={<RequirePermission module="mgmt_reports"><GrowthPage /></RequirePermission>} />
                <Route path="/major-courses/:group" element={<RequirePermission area="leads"><CourseGroupPage /></RequirePermission>} />
                <Route path="/invoices" element={<RequirePermission module="bookings"><InvoicesPage /></RequirePermission>} />
                <Route path="/reports/team" element={<RequirePermission module="team_report"><TeamReportPage /></RequirePermission>} />
                <Route path="/reports/funnel" element={<RequirePermission module="funnel_report"><FunnelReportPage /></RequirePermission>} />
                <Route path="/invoice-payments" element={<RequirePermission module="bookings"><InvoicePaymentsPage /></RequirePermission>} />
                <Route path="/invoices/:id" element={<InvoiceRedirect />} />
                <Route path="/orders" element={<RequirePermission module="orders"><OrdersPage key="orders" /></RequirePermission>} />
                <Route path="/booking-list" element={<RequirePermission module="booking_list"><OrdersPage key="bookings" bookings /></RequirePermission>} />
                <Route path="/enrolled-courses" element={<RequirePermission area="leads"><EnrolledCoursesPage /></RequirePermission>} />
                <Route path="/upsell" element={<RequirePermission area="leads"><UpsellPage /></RequirePermission>} />
                <Route path="/team-dashboard" element={<TeamDashboardPage />} />
                <Route path="/tasks" element={<TasksPage />} />
                <Route path="/video-editing" element={<VeDashboardPage />} />
                <Route path="/video-editing/videos" element={<VeVideosPage />} />
                <Route path="/video-editing/pending" element={<VePendingPage />} />
                <Route path="/video-editing/management" element={<VeManagementPage />} />
                <Route path="/video-editing/settings" element={<VeSettingsPage />} />
                <Route path="/requests" element={<RequestsPage />} />
                <Route path="/scorecards" element={<ScorecardsPage />} />
                <Route path="/kra-setup" element={<KraSetupPage />} />
                <Route path="/teams" element={<TeamsPage />} />
                <Route path="/team-members" element={<TeamMembersPage />} />
                <Route path="/performance" element={<PerformancePage />} />
                <Route path="/tm-payments" element={<TmPaymentsPage />} />
                <Route path="/inner-circle" element={<InnerCirclePage />} />
                <Route path="/tm-payment-rows" element={<TmPaymentRowsPage />} />
                <Route path="/all-purchases" element={<PurchasesPage />} />
                <Route path="/affiliate-links" element={<RequirePermission module="affiliates"><AffiliateLinksPage /></RequirePermission>} />
                <Route path="/teams-roles" element={<TeamsRolesPage />} />
                <Route path="/webinars" element={<MeetingsPage webinars />} />
                <Route path="/consultations" element={<RequirePermission module="calendar"><MeetingsPage key="consultations" consultations /></RequirePermission>} />
                <Route path="/expenses" element={<RequirePermission module="expenses"><ExpensesPage /></RequirePermission>} />
                <Route path="/gst-reconciliation" element={<RequirePermission module="gst_reconciliation"><GstPage /></RequirePermission>} />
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
                {/* HR & Payroll (as in Pride): each page by the team's access (Access Control → HR & Payroll) */}
                <Route path="/hr/holidays" element={<RequirePermission module="hr" action="holidays_view"><HolidaysPage /></RequirePermission>} />
                <Route path="/hr/leaves" element={<RequirePermission module="hr" action="leaves_view"><LeavesPage /></RequirePermission>} />
                <Route path="/hr/summary" element={<RequirePermission module="hr" action="summary"><SummaryPage /></RequirePermission>} />
                <Route path="/hr/attendance-report" element={<RequirePermission module="hr" action="attendance_report"><AttendanceReportPage /></RequirePermission>} />
                <Route path="/hr/salary" element={<RequirePermission module="hr" action="salary"><SalaryPage /></RequirePermission>} />
                <Route path="/hr/staff" element={<RequirePermission module="hr" action="staff"><HrStaffPage /></RequirePermission>} />
                <Route path="/hr/settings" element={<RequirePermission module="hr" action="settings"><HrSettingsPage /></RequirePermission>} />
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
                  path="/integrations/tagmango/logs"
                  element={
                    <RequirePermission module="settings" action="edit">
                      <TagMangoLogsPage />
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
                <Route path="/ai-calling/templates" element={<RequirePermission module="ai_calling"><AiTemplatesPage /></RequirePermission>} />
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
