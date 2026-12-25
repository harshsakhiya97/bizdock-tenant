import { GraduationCap, Filter, Bot, ChartNoAxesColumn, CreditCard, HardDrive, Sparkles, Megaphone, MessageCircle, PhoneCall, PhoneOutgoing, Plug, Video, type LucideIcon } from 'lucide-react'

/** the scopes a Zoom Server-to-Server app needs for BizDock (Add with keys) */
export const ZOOM_KEYS_SCOPES: { label: string; items: string[] }[] = [
  { label: 'Account info', items: ['user:read:user:admin'] },
  { label: 'Meetings', items: ['meeting:read:meeting:admin', 'meeting:write:meeting:admin', 'meeting:update:meeting:admin', 'meeting:delete:meeting:admin'] },
  { label: 'Registrants', items: ['meeting:write:registrant:admin', 'meeting:read:list_registrants:admin', 'meeting:update:registration_question:admin'] },
  {
    label: 'Webinars (only with the Zoom Webinars add-on)',
    items: ['webinar:read:webinar:admin', 'webinar:write:webinar:admin', 'webinar:update:webinar:admin', 'webinar:delete:webinar:admin', 'webinar:write:registrant:admin', 'webinar:read:past_qa:admin'],
  },
  { label: 'Attendance', items: ['report:read:list_meeting_participants:admin', 'report:read:list_webinar_participants:admin'] },
  { label: 'Q&A and polls', items: ['meeting:read:past_qa:admin', 'meeting:read:list_poll_results:admin', 'webinar:read:list_past_polls:admin'] },
  { label: 'Chat (cloud recording)', items: ['cloud_recording:read:list_recording_files:admin'] },
  { label: 'Past sessions and their recordings', items: ['meeting:read:list_past_instances:admin', 'cloud_recording:read:list_user_recordings:admin'] },
  { label: 'Delete from Zoom after it’s in Drive (optional)', items: ['cloud_recording:delete:meeting_recording:admin'] },
]

/** a prompt for Claude in Chrome that makes the Zoom Server-to-Server app (the person is logged in to Zoom as the owner / admin) */
export const zoomKeysPrompt = (webhookUrl: string) => `In Chrome I'm logged in at https://marketplace.zoom.us as the owner / admin of the Zoom account I want to connect to BizDock. Create a Server-to-Server OAuth app for it. Don't change or delete any other app. Never read out or copy the Client ID / Client Secret / Account ID / Secret Token into this chat; I'll copy them myself. If something on screen doesn't match, stop and tell me what you see.

1. Top right: Develop → Build App → choose "Server-to-Server OAuth app" → Create. Name it: BizDock
   (If it says an app named BizDock already exists, open that one instead of creating another.)
2. Information page: Short description "Connects this Zoom account to BizDock CRM: meetings, registrants, attendance." Company name: BizDock. Developer name: Harsh Sakhiya. Developer email: harshsakhiya97@gmail.com. Continue.
3. Feature page: leave it for now (step 6 sets it). Continue.
4. Scopes → Add Scopes. Search and tick each of these (pick the ":admin" one; if one doesn't exist, skip it and tell me):
${ZOOM_KEYS_SCOPES.flatMap((g) => g.items).join('\n')}
   Press Done, then Continue.
5. Activation → Activate your app.
6. Open the app's Feature page again → turn on Event Subscriptions → Add Event Subscription. Subscription name: BizDock recordings. Method: Webhook. Event notification endpoint URL: ${webhookUrl}
   Add Events → Recording → tick "All Recordings have completed" → Done. Don't press Validate yet.
7. Stop and tell me only: "Copy the Account ID, Client ID and Client secret (App Credentials) and the Secret Token (Feature page) into BizDock's Add Zoom form, press Connect, then tell me done." Wait until I say done.
8. Press Validate next to the endpoint URL. If it doesn't say validated, stop and tell me the message. Then Save.
9. Tell me only: which scopes you couldn't find, whether activation succeeded, and whether the webhook validated and is saved.`

/**
 * a second prompt for Claude in Chrome, after the keys are saved: turns on the Zoom app's Event Subscriptions so Zoom
 * tells BizDock when a recording is ready (Auto-import recordings); url = this account's webhook address
 */
export const zoomWebhookPrompt = (url: string) => `In Chrome I'm logged in at https://marketplace.zoom.us as the owner / admin of the Zoom account that is connected to BizDock with its Server-to-Server app named BizDock. Turn on its Event Subscriptions so Zoom tells BizDock when a recording is ready. Don't change or delete any other app, and don't change this app's scopes. Never read out or copy the Secret Token (or any other key) into this chat; I'll copy it myself. If something on screen doesn't match, stop and tell me what you see.

1. Top right: Manage → open the app named BizDock (Server-to-Server OAuth). If there is no such app, stop and tell me.
2. Open its Feature page (left menu "Feature" / "Features").
3. Find the Secret Token on that page. Stop and tell me only: "The Secret Token is on screen. Copy it into BizDock (System Connections → Zoom → Settings → Webhook Secret Token), press Save there, then tell me done." Wait until I say done.
4. Turn on Event Subscriptions → Add Event Subscription. Subscription name: BizDock recordings. Method: Webhook.
5. Event notification endpoint URL: ${url}
6. Add Events → Recording → tick "All Recordings have completed" → Done.
7. Press Validate next to the URL. If it doesn't say validated, stop and tell me the message.
8. Press Save, then Continue to the end (the app stays activated).
9. Tell me only: whether Validate succeeded, and that the subscription with the event "All Recordings have completed" is saved.`

/** a prompt for Claude in Chrome that opens Razorpay's API keys (the person is logged in to the Razorpay Dashboard) */
export const razorpayKeysPrompt = () => `In Chrome I'm logged in at https://dashboard.razorpay.com as an owner / admin of the Razorpay account I want to connect to BizDock CRM. Help me get its API keys. Never read out, copy or paste the Key Secret (or the Key ID) into this chat; I'll copy them myself. Don't change any other setting. If something on screen doesn't match, stop and tell me what you see.

1. Top bar: check whether the dashboard is in Test mode or Live mode and tell me which. Don't switch it; I'll tell you if I want the other one.
2. Open Account & Settings (left menu, or the profile menu) → API keys (under "Website and app settings").
3. If a key is already listed: tell me its Key ID's first 9 characters only (e.g. rzp_live_) and its created date, and ask me before pressing Regenerate — regenerating stops the old key working wherever it's used.
   If no key is listed: press "Generate key".
4. When Razorpay shows the Key ID and Key Secret, stop and tell me only: "Keys are on screen — copy them now (the secret is shown once)". Don't close that window.`

const G_RULES = `Never read out, copy or paste any secret (developer token, client secret, refresh token) into this chat — stop and let me copy each one myself. Ask me before any final Create / Send / Accept / Submit / Publish click. Don't change any campaign, budget or billing setting. If a screen doesn't match these steps, stop and tell me what you see.`

/**
 * Google Ads through one BizDock manager (MCC) account: four prompts for Claude in Chrome, in order, each on the right
 * login (the client's or BizDock's)
 */
export const googleAdsPrompts = (): { title: string; who: string; text: string }[] => [
  {
    title: '1. Client: find the Customer ID',
    who: 'On the client’s Google login (the one that runs their Google Ads)',
    text: `In Chrome I'm logged in to Google with the login that runs our Google Ads. ${G_RULES}

Open https://ads.google.com. Tell me the name and 10-digit customer ID (xxx-xxx-xxxx, top right / account picker) of every Google Ads account this login can see, and for each one whether a manager account is already linked (Admin → Access and security → Managers). Don't change anything.`,
  },
  {
    title: '2. BizDock: create the manager and send the link request',
    who: 'On BizDock’s Google login',
    text: `In Chrome I'm logged in to Google with BizDock's login. BizDock is a CRM that reads its clients' Google Ads spend (read only) through ONE BizDock manager (MCC) account. ${G_RULES}

1. If this login has no Google Ads manager account yet: open https://ads.google.com/home/tools/manager-accounts/ and create one. Name: BizDock. Use: "Manage other people's accounts". Country: India. Time zone: (GMT+05:30) India Standard Time. Currency: Indian Rupee (INR). Ask me before the final Create. If Google refuses this email, stop and tell me. If a BizDock manager already exists, just open it.
2. Tell me the BizDock manager's 10-digit ID.
3. In the manager → Accounts → blue + → "Link existing account" → ask me for the client's customer ID → ask me, then send the link request. Tell me it's sent.`,
  },
  {
    title: '3. Client: accept BizDock’s request',
    who: 'On the client’s Google login again',
    text: `In Chrome I'm logged in to Google with the login that runs our Google Ads. ${G_RULES}

Open https://ads.google.com in the ad account BizDock asked to link → Admin → Access and security → Managers. Find the pending request from the manager account "BizDock", tell me its manager ID, and ask me before pressing Accept (or Approve). After accepting, confirm BizDock shows under Managers. Don't change any other access.`,
  },
  {
    title: '4. BizDock: developer token and keys (once)',
    who: 'On BizDock’s Google login (the same login as the manager)',
    text: `In Chrome I'm logged in to Google with BizDock's login, which owns the BizDock Google Ads manager (MCC) account. Get the keys BizDock CRM needs to read the linked accounts' spend (read only). ${G_RULES}

1. Developer token: in the BizDock manager → Admin (Tools) → API Center (https://ads.google.com/aw/apicenter). If it asks for the API terms / application, fill it in: company BizDock; contact email = this login; use: internal CRM reporting of ad spend for our own and our clients' linked accounts, read only, no campaign changes; ask me for the website. Stop before Submit. Tell me the access level (Test / Basic / Standard) and stop so I copy the token myself. If it's Test, open "Apply for Basic access", fill it the same way and stop before Submit.
2. Google Cloud: https://console.cloud.google.com → create a project "BizDock Ads" (ask me before Create) → APIs & Services → Library → enable "Google Ads API".
3. OAuth consent screen (Google Auth Platform): app name "BizDock Ads", support and developer email = this login, Audience: External. Save. Then Audience → "Publish app" → In production (ask me before Publish). Don't leave it in Testing: Testing refresh tokens expire after 7 days. "Unverified app" is fine (only this login uses it).
4. Credentials → Create credentials → OAuth client ID → Web application, name "BizDock", Authorized redirect URI https://developers.google.com/oauthplayground → Create → stop so I copy the Client ID and Client Secret myself.
5. https://developers.google.com/oauthplayground → gear icon → tick "Use your own OAuth credentials" → wait while I paste the Client ID and Secret → close. In "Input your own scopes" type https://www.googleapis.com/auth/adwords → Authorize APIs → pick this login → if Google says the app isn't verified: Advanced → Go to BizDock Ads → Allow → "Exchange authorization code for tokens" → stop so I copy the Refresh token myself.
6. Finish with where each value goes in BizDock → System Connections → Google Ads (field names only, no secrets): Developer token, OAuth Client ID, OAuth Client Secret, Refresh token, Manager (MCC) ID = the BizDock manager ID, Customer IDs = the client's customer ID(s).`,
  },
]

/** a prompt for Claude in Chrome that makes a Gemini API key in Google AI Studio */
export const geminiKeyPrompt = () => `In Chrome I'm logged in to Google with the account that should own our Gemini AI key. Help me get a Gemini API key for my CRM "BizDock". Never read out, copy or paste the API key into this chat — when it's on screen, stop and tell me to copy it myself. Ask me before any final Create / Save / Upgrade click. Don't change billing or anything else. If a screen doesn't match, stop and tell me what you see.

1. Open https://aistudio.google.com/apikey (Google AI Studio → Get API key). Accept the terms only if I say so.
2. Press "Create API key". If it asks for a Google Cloud project, create or pick one named "BizDock AI" (ask me first).
3. When the key is shown, stop and tell me "Copy the API key now".
4. Then tell me (no secrets): the project name, and whether it's on the Free tier or the Paid tier (the "Plan" / "Billing" column next to the key, or https://aistudio.google.com/usage). Don't set up billing; if I want the Paid tier I'll do it myself.`

/** HelloRix: a prompt for Claude in Chrome that creates the API key and checks the linked number and the wallet */
export const hellorixKeyPrompt = () => `In Chrome I'm logged in to HelloRix (app.hellorix.ai) as the account's owner or admin. Help me get an API key to connect HelloRix's AI calling to my CRM "BizDock". Never read out, copy or paste the API key into this chat — when it's on screen, stop and tell me to copy it myself. Ask me before any final Create / Save click. Don't recharge the wallet, start calls or change anything else. If a screen doesn't match, stop and tell me what you see.

1. Open Developers → API keys.
2. Create a new key named "BizDock" with the permissions campaigns.run and campaigns.view (nothing more).
3. When the key is shown (it starts with hlx_live_), stop and tell me "Copy the API key now".
4. Then tell me (no secrets): which mobile numbers are linked for calling (Numbers / Phone numbers), and the wallet balance. If no number is linked or the wallet is empty, tell me so; I'll do that myself.`

/** Claude API: a prompt for Claude in Chrome that makes an API key in the Anthropic Console */
export const claudeKeyPrompt = () => `In Chrome I'm logged in to the Anthropic Console (console.anthropic.com) as the organisation's admin. Help me get a Claude API key for my CRM "BizDock". Never read out, copy or paste the API key into this chat — when it's on screen, stop and tell me to copy it myself. Ask me before any final Create / Save click. Don't buy credits or change billing or anything else. If a screen doesn't match, stop and tell me what you see.

1. Open Settings → API keys (console.anthropic.com/settings/keys).
2. Create a key named "BizDock" (in the default workspace).
3. When the key is shown (it starts with sk-ant-), stop and tell me "Copy the API key now".
4. Then open Settings → Billing and tell me (no secrets) the credit balance, so I know the key can be used.`

export const tagmangoPrompt = () => `In Chrome I'm logged in to my TagMango creator dashboard. Help me connect TagMango to my CRM "BizDock". Never read out, copy or paste an API key into this chat — if one is on screen, stop and tell me to copy it myself. Don't change any setting, course or payment. If a screen doesn't match, stop and tell me what you see.

1. Tell me the dashboard address from the address bar, without https:// (e.g. mydomain.tagmango.com or our own domain) — I'll paste it in BizDock.
2. Look for an API / Developer / Integrations section (Settings → Integrations, or Account). If an "External API key" is there, stop and tell me "Copy the API key now".
3. If there is none, tell me so: the external API key is on TagMango's Ultimate plan and comes from the TagMango account manager. Draft a short WhatsApp / email to them asking for the external API key for our account.`

export const flexiPrompt = () => `In Chrome I'm logged in to FlexiFunnels. Help me send my opt-ins and purchases to my CRM "BizDock" by webhook. I'll paste the two BizDock webhook URLs (Opt-ins and Purchases) below this message when you ask. Ask me before every Save click. Don't change anything else on the pages or products. If a screen doesn't match, stop and tell me what you see.

1. Ask me for the Opt-ins URL and the Purchases URL.
2. Opt-ins: list my funnels and pages that have a lead / opt-in form and ask which ones to connect. For each: open the page in the editor → click the form element → Webhook settings → paste the Opt-ins URL → Save (ask first).
3. Purchases: open Products, list them and ask which ones to connect. For each: open the product → Set Rules → Webhook URL → paste the Purchases URL → Save (ask first).
4. At the end tell me which forms and products now have the webhook, and which you skipped.`

export const facebookAdsPrompt = () => `In Chrome I'm logged in to Meta Business Suite (business.facebook.com) as the business's admin. Help me get the keys to connect our Facebook ad account to my CRM "BizDock". Never read out, copy or paste an access token into this chat — when it's on screen, stop and tell me to copy it myself. Ask me before any final Add / Generate / Save click. Don't change ads, budgets or billing. If a screen doesn't match, stop and tell me what you see.

1. Settings → Business info: tell me the Business Manager ID.
2. Settings → Accounts → Ad accounts: list them with their IDs (act_…) and ask which one to connect.
3. Settings → Accounts → Pages: tell me the Page ID our lead ads run from.
4. Settings → Users → System users: use a system user named "BizDock" (create it as Admin if there is none — ask first). Assign it the chosen ad account (View performance / Manage campaigns) and the Page (lead access).
5. On that system user press Generate token, pick our app, tick ads_read, leads_retrieval and pages_read_engagement, set it to never expire. When the token is shown, stop and tell me "Copy the token now".`

export const callyzerPrompt = () => `In Chrome I'm logged in to the Callyzer web dashboard (app.callyzer.co) as the admin. Help me connect Callyzer to my CRM "BizDock". Never read out, copy or paste the API key into this chat — when it's on screen, stop and tell me to copy it myself. Ask me before any Generate / Save click. Don't change anything else. If a screen doesn't match, stop and tell me what you see.

1. Open Connectors → API & Webhook → API Config.
2. If there is no API access key, generate one (ask me first). When it's shown, stop and tell me "Copy the API key now".
3. Then tell me (no secrets) how many team members / devices are on the account and whether call recording sync is on.`

export const interaktPrompt = () => `In Chrome I'm logged in to Interakt (app.interakt.ai) as an admin. Help me connect our WhatsApp to my CRM "BizDock". Never read out, copy or paste the secret key into this chat — when it's on screen, stop and tell me to copy it myself. Don't change any setting, template or campaign. If a screen doesn't match, stop and tell me what you see.

1. Open Settings → Developer Setting. When the Secret Key is shown, stop and tell me "Copy the Secret Key now" (copy it exactly as shown).
2. Tell me the WhatsApp business number connected to this account, and how many approved message templates there are.`

export type ProviderId = 'flexifunnels' | 'tagmango' |'whatsapp' | 'facebook_ads' | 'callyzer' | 'zoom' | 'voice_call' | 'perisclaw' | 'razorpay' | 'google_ads' | 'google_drive' | 'gemini' | 'hellorix' | 'claude'
export type ProviderField = {
  key: string
  label: string
  /** shown masked, never echoed back in full */
  secret?: boolean
  required?: boolean
  placeholder?: string
  options?: string[]
  hint?: string
}
export type Provider = {
  id: ProviderId
  name: string
  icon: LucideIcon
  color: string
  description: string
  usedFor: string
  fields: ProviderField[]
  /** several accounts can be connected (each with its own name) */
  multiple?: boolean
  /** placeholder for the account name */
  accountHint?: string
  /** steps to get the keys, shown in the connect drawer (a step can carry grouped lists, e.g. scopes) */
  guide?: (string | { text: string; groups: { label: string; items: string[] }[] })[]
}

export const PROVIDERS: Provider[] = [
  {
    id: 'flexifunnels',
    name: 'FlexiFunnels',
    icon: Filter,
    color: '#7c3aed',
    description: 'Opt-ins and purchases from your FlexiFunnels pages, sent here by webhook (FlexiFunnels has no API to pull from).',
    usedFor: 'Leads from FlexiFunnels forms, payments from FlexiFunnels products',
    guide: [
      'Pick the funnel the FlexiFunnels leads should go to, and press Connect. BizDock makes two webhook URLs on that funnel: one for opt-ins, one for purchases.',
      'Opt-ins: in FlexiFunnels open your page → click the form → Webhook settings → paste the Opt-ins URL. Do it on every form.',
      'Purchases: in FlexiFunnels → Products → the product → Set Rules → paste the Purchases URL. Do it on every product.',
      'Send one test opt-in and one test purchase, then in the funnel’s Webhooks tab map the fields (name, phone, email, amount…). After that every new opt-in becomes a lead and every purchase is logged as a payment on its lead.',
      'Only new opt-ins and purchases come in by webhook; older ones need a CSV import (Leads → Import).',
    ],
    fields: [{ key: 'funnel_id', label: 'Funnel', required: true, hint: 'FlexiFunnels leads are added to this funnel’s first stage; purchases are logged on the lead.' }],
  },
  {
    id: 'tagmango',
    name: 'TagMango',
    icon: GraduationCap,
    color: '#f2700f',
    description: 'Your TagMango courses, customers and purchases (paid course = Customer, free sign-up = Enquiry).',
    usedFor: 'Customers and enquiries from TagMango, course purchases, webinar sign-ups',
    guide: [
      'API key: TagMango’s external API key (starts with tm…). It is on the Ultimate plan; ask your TagMango account manager for it.',
      'Dashboard address: the address in your browser when you’re in your TagMango dashboard (e.g. mydomain.tagmango.com), without https://. TagMango needs it on every call.',
      'Paste both below and press Connect. BizDock brings in everything once (it can take an hour for a big account), then syncs every 15 minutes: courses go to Masters, people who paid become Customers with their purchases, and sign-ups who bought nothing become Enquiries.',
    ],
    fields: [
      { key: 'api_key', label: 'API key', secret: true, required: true, placeholder: 'tm…', hint: 'TagMango’s external API key (from your TagMango account manager).' },
      { key: 'whitelabel_host', label: 'TagMango dashboard address', required: true, placeholder: 'mydomain.tagmango.com', hint: 'The address you open your TagMango dashboard on (e.g. mydomain.tagmango.com or your own domain), without https://. TagMango needs it on every API call (x-whitelabel-host).' },
    ],
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp',
    icon: MessageCircle,
    color: '#25d366',
    description: 'WhatsApp Business API for sending messages from leads, clients and workflows.',
    usedFor: 'Lead & client messages, booking confirmations, workflow steps',
    // several WhatsApp numbers (WATI and / or Interakt), one the default; fields per provider below
    multiple: true,
    accountHint: 'e.g. Sales WhatsApp',
    fields: [],
  },
  {
    id: 'facebook_ads',
    name: 'Facebook Ads account',
    icon: Megaphone,
    color: '#1877f2',
    description: 'Your Meta (Facebook / Instagram) ad account, for ad spend, campaign results and lead forms.',
    usedFor: 'Ad spend & cost per lead on funnels, Facebook lead forms into leads',
    multiple: true,
    fields: [
      { key: 'ad_account_id', label: 'Ad account ID', required: true, placeholder: 'act_1234567890', hint: 'Meta Business Suite → Settings → Ad accounts' },
      { key: 'business_id', label: 'Business Manager ID', placeholder: '1234567890' },
      { key: 'page_id', label: 'Facebook Page ID', placeholder: 'For lead forms', hint: 'The page your lead ads run from' },
      { key: 'access_token', label: 'System user access token', secret: true, required: true, hint: 'Business Settings → System users → Generate token (ads_read, leads_retrieval)' },
    ],
  },
  {
    id: 'callyzer',
    name: 'Callyzer',
    icon: PhoneCall,
    color: '#2563eb',
    description: 'Call logs from your team’s phones, matched to leads by phone number.',
    usedFor: 'Call history on leads, caller reports',
    fields: [
      { key: 'api_key', label: 'API access key', secret: true, required: true, hint: 'Callyzer → Connectors → API & Webhook → API Config' },
    ],
  },
  {
    id: 'razorpay',
    name: 'Razorpay',
    icon: CreditCard,
    color: '#0c2451',
    description: 'Your Razorpay accounts’ payments, brought in every 5 minutes and matched to leads by phone / email. Add as many accounts as you use.',
    usedFor: 'Payments → Razorpay',
    multiple: true,
    accountHint: 'e.g. Pride Creative Studio, Paid Podcast',
    guide: [
      'Sign in at dashboard.razorpay.com. Pick Test or Live mode at the top (the keys differ).',
      'Account & Settings → API keys → Generate key (or Regenerate). Razorpay shows the Key ID and the Key Secret once — copy both into the boxes below.',
      'Press Connect: BizDock checks the keys straight away, then brings in the last 90 days of payments.',
    ],
    fields: [
      { key: 'key_id', label: 'Key ID', required: true, placeholder: 'rzp_live_…', hint: 'The public key (starts with rzp_live_ or rzp_test_).' },
      { key: 'key_secret', label: 'Key Secret', secret: true, required: true, hint: 'The secret key, shown once when the key is generated.' },
      {
        key: 'auto_capture',
        label: 'Auto-capture authorized payments',
        options: ['On', 'Off'],
        hint: 'A backup to Razorpay’s own auto-capture: every 5 minutes, a payment still “Authorized” is captured for its full amount (once each).',
      },
    ],
  },
  {
    id: 'google_ads',
    name: 'Google Ads',
    icon: ChartNoAxesColumn,
    color: '#1a73e8',
    description: 'Your Google Ads accounts’ spend per campaign, ad group and ad, brought in every 3 hours.',
    usedFor: 'Ad spend & cost per lead on funnels (Funnel → Google Ads, Overview)',
    guide: [
      'BizDock’s Google login owns one manager (MCC) account; each client’s ad account links under it (BizDock sends the request, the client accepts it in Admin → Access and security → Managers).',
      'Access: Google now ties Google Ads API access to the Google Cloud project (Explorer or Basic access reads real accounts; Test Account access only reads test accounts). The developer token is still sent with every call: copy it from the manager’s API Center.',
      'Google Cloud project → enable “Google Ads API” → OAuth consent screen → Publish app (In production; Testing tokens expire after 7 days) → Credentials → OAuth client ID (Web application) with the redirect https://developers.google.com/oauthplayground.',
      'OAuth Playground → use your own client ID / secret → scope https://www.googleapis.com/auth/adwords → Authorize with BizDock’s login → Exchange for tokens → copy the Refresh token.',
      'Manager ID: the BizDock manager. Customer IDs: the client’s 10-digit IDs (several: separate with commas).',
      'Press Connect: BizDock logs in, lists the ad accounts and brings in the last 90 days.',
    ],
    fields: [
      { key: 'developer_token', label: 'Developer token', secret: true, required: true, hint: 'BizDock manager account → Admin → API Center (Google still asks for it, even though access now follows the Cloud project).' },
      { key: 'client_id', label: 'OAuth Client ID', required: true, placeholder: '…apps.googleusercontent.com' },
      { key: 'client_secret', label: 'OAuth Client Secret', secret: true, required: true },
      { key: 'refresh_token', label: 'Refresh token', secret: true, required: true, hint: 'From the OAuth Playground, with the adwords scope.' },
      { key: 'login_customer_id', label: 'Manager (MCC) ID', placeholder: '123-456-7890', hint: 'If the ad accounts sit under a manager account.' },
      { key: 'customer_ids', label: 'Customer IDs', placeholder: '123-456-7890, 234-567-8901', hint: 'The ad accounts to bring in. Empty: every account the login sees.' },
    ],
  },
  {
    id: 'google_drive',
    name: 'Google Drive',
    icon: HardDrive,
    color: '#188038',
    description: 'Your Google Drives inside BizDock (the Drive page), and Zoom recordings saved into them. Connect as many as you use.',
    usedFor: 'Drive page (files and folders), Zoom recordings (each Zoom account picks its Drive and folder)',
    fields: [],
    multiple: true,
  },
  {
    id: 'gemini',
    name: 'Gemini AI',
    icon: Sparkles,
    color: '#1a73e8',
    description: 'Your Google Gemini API key and the model BizDock’s AI features (AI Insights) use.',
    usedFor: 'AI Insights (the AI button on every page), Lead AI Insights (each lead’s summary), Write with AI in AI Calling templates',
    guide: [
      'Open Google AI Studio → Get API key (aistudio.google.com/apikey) → Create API key (in a project, e.g. “BizDock AI”). Copy the key.',
      'Free tier: no bill, but daily limits, and Google may use the data to improve its models. Paid tier: billed by Google Cloud for what you use.',
      'Paste the key: the Model list fills with the models it can use. Pick one (Flash is fast and cheap, Pro is smarter and costs more) and press Connect.',
    ],
    fields: [
      { key: 'api_key', label: 'API key', secret: true, required: true, hint: 'Google AI Studio → Get API key.' },
      { key: 'model', label: 'Model', required: true, hint: 'The models this key can use (Flash: fast and cheap · Pro: smarter, costs more).' },
      { key: 'monthly_limit', label: 'Monthly AI limit (₹)', placeholder: 'e.g. 500', hint: 'AI Insights stops for the month once the estimated cost reaches this. Empty: no limit.' },
      { key: 'price_in', label: 'Price per 1M input tokens (₹)', placeholder: '26', hint: 'Google’s price for your model (ai.google.dev/pricing) in ₹, for the estimate. Free tier: 0.' },
      { key: 'price_out', label: 'Price per 1M output tokens (₹)', placeholder: '215', hint: 'Output includes the model’s thinking.' },
    ],
  },
  {
    id: 'claude',
    name: 'Claude API',
    icon: Bot,
    color: '#c2410c',
    description: 'Your Anthropic Claude API key and model. Used to fix the speaker labels (Team / Customer) of old call transcripts, and to write lead summaries when Gemini fails.',
    usedFor: 'Callyzer → History logs → Sync transcripts (fixes old transcripts), Lead AI Insights when Gemini fails',
    guide: [
      'Log in at console.anthropic.com → Settings → API keys → Create key (e.g. “BizDock”). Copy it (sk-ant-…).',
      'The key uses the credits on your Anthropic account (Settings → Billing).',
      'Paste the key: the Model list fills with the models it can use. Pick one (Haiku is cheapest, Sonnet is a good balance) and press Connect. Untick the card when you don’t need it.',
    ],
    fields: [
      { key: 'api_key', label: 'API key', secret: true, required: true, hint: 'Anthropic Console → Settings → API keys.' },
      { key: 'model', label: 'Model', required: true, hint: 'The models this key can use (Haiku: cheapest · Sonnet: balanced · Opus: smartest, costs most).' },
    ],
  },
  {
    id: 'hellorix',
    name: 'AI Calling',
    icon: PhoneOutgoing,
    color: '#0f766e',
    description: 'HelloRix voice AI: calls leads with your script (template), and brings back the outcome, summary, answers, recording and cost.',
    usedFor: 'AI Calling (individual calls, call history, templates), Call from AI on leads, the AI call workflow step',
    guide: [
      'Log in at app.hellorix.ai → Developers → API keys → create a key with the campaigns.run and campaigns.view permissions. Copy it (hlx_live_…).',
      'Link a mobile number in HelloRix (the number calls are made from) and recharge the HelloRix wallet: each call’s cost is taken from it.',
      'Paste the key and set the calling hours, then Connect. The account’s calling numbers show on the card; templates (with their voice) are made in AI Calling → Templates.',
    ],
    fields: [
      { key: 'api_key', label: 'API key', secret: true, required: true, hint: 'HelloRix → Developers → API keys (campaigns.run + campaigns.view).' },
      { key: 'insights', label: 'After the call', options: ['full', 'outcome'], hint: 'Full: outcome, summary and the collected answers. Outcome only: just the outcome.' },
      { key: 'hours_start', label: 'Calling hours from', placeholder: '10:00' },
      { key: 'hours_end', label: 'Calling hours to', placeholder: '19:00' },
      { key: 'hours_days', label: 'Calling days' },
    ],
  },
  {
    id: 'zoom',
    name: 'Zoom',
    icon: Video,
    color: '#0b5cff',
    description: 'Create Zoom meetings and webinars from meetings, the calendar and workflows, and pull attendance, Q&A and chat.',
    usedFor: 'Meetings, webinars, attendance and comments',
    multiple: true,
    accountHint: 'e.g. Pride main, TVS webinars',
    guide: [
      'Sign in at marketplace.zoom.us with the Zoom account’s owner or admin.',
      'Bottom left, click “Developers — Build on Zoom’s platform”. It opens the Created apps page. (Not there? Your Zoom role needs the “Server-to-Server OAuth app” permission: zoom.us → Admin → User Management → Roles → Advanced features.)',
      'Top left, next to “Developer”, click the blue + → Build an app → pick “Server-to-Server OAuth app” → Create, and name it (e.g. BizDock).',
      'App credentials (the first page) shows the Account ID, Client ID and Client secret — copy them into the boxes below.',
      'Information: fill a short description, company name, and the developer’s name and email (needed to activate).',
      {
        text: 'Scopes → Add Scopes: paste each name into “Search scope”, tick it, and press Done at the end.',
        groups: ZOOM_KEYS_SCOPES,
      },
      'Activation → Activate your app. Then fill the boxes below and press Connect: BizDock checks the keys straight away.',
    ],
    fields: [
      { key: 'account_id', label: 'Account ID', required: true, hint: 'The first value on your app’s App credentials page (step 3 above).' },
      { key: 'client_id', label: 'Client ID', required: true, hint: 'Just below the Account ID on the App credentials page.' },
      { key: 'client_secret', label: 'Client secret', secret: true, required: true, hint: 'Below the Client ID — click the copy icon next to it (or the eye to show it).' },
      { key: 'webhook_secret', label: 'Webhook Secret Token', secret: true, hint: 'Only for Auto-import recordings: this app → Features → Event Subscriptions → Secret Token (copy it). Zoom signs every “recording ready” message with it.' },
      { key: 'host_email', label: 'Host (Zoom user email)', placeholder: 'host@yourcompany.com', hint: 'Meetings are created under this Zoom user. Empty = the app’s owner.' },
      { key: 'host_key', label: 'Host key', placeholder: '6-digit host key', hint: 'Zoom → Profile → Host key. Shown when someone joins, to claim host if Zoom opens them as a guest.' },
      { key: 'cloud_record', label: 'Cloud-record meetings', options: ['Yes', 'No'], hint: 'Needed to fetch the in-meeting chat afterwards.' },
      { key: 'is_default', label: 'Default account', options: ['No', 'Yes'], hint: 'Picked first for new meetings and workflow steps.' },
      { key: 'drive_id', label: 'Save recordings in Google Drive', hint: 'Every file Zoom gives (videos, audio, each person’s audio, transcript, chat…), past and new, with Zoom’s file names, in <picked folder> / BizDock / Zoom / a folder per meeting (its title in BizDock · date, time). No folder picked = My Drive / BizDock / Zoom. Connect Google Drive first.' },
    ],
  },
  {
    id: 'voice_call',
    name: 'Voice Call',
    icon: PhoneOutgoing,
    color: '#ea580c',
    description: 'Automatic one-way voice calls (recorded message) and click-to-call.',
    usedFor: 'Reminder calls in workflows, click-to-call from leads',
    fields: [
      { key: 'vendor', label: 'Provider', required: true, options: ['Exotel', 'Knowlarity', 'MyOperator', 'Twilio', 'Plivo', 'Other'] },
      { key: 'caller_id', label: 'Caller ID / virtual number', required: true },
      { key: 'api_key', label: 'API key / SID', required: true },
      { key: 'api_token', label: 'API token', secret: true, required: true },
    ],
  },
  {
    id: 'perisclaw',
    name: 'Perisclaw',
    icon: Plug,
    color: '#7c3aed',
    description: 'Connect Perisclaw with its API URL and key.',
    usedFor: 'To be wired up when the integration is built',
    fields: [
      { key: 'api_url', label: 'API URL', required: true, placeholder: 'https://' },
      { key: 'api_key', label: 'API key', secret: true, required: true },
    ],
  },
]

/** WATI: a prompt for Claude in Chrome that opens the API Docs (endpoint and token) and adds BizDock's webhook */
export const watiPrompt = (webhookUrl: string | null) => `In Chrome I'm logged in to WATI (app.wati.io) as an admin. I want to connect it to BizDock. Don't change, delete or send anything else in WATI (no contacts, templates, broadcasts or chatbots). Never read out or copy the Access Token into this chat; I'll copy it myself. Never type my password: if WATI asks for it, stop and let me type it. If something on screen doesn't match, stop and tell me what you see.

1. Open API Docs (left menu, or the menu under my profile at the top right).
2. Tell me the API Endpoint shown there (it looks like https://live-mt-server.wati.io/123456) and tell me "The Access Token is on screen — copy it into BizDock (without Bearer)".${
  webhookUrl
    ? `
3. Then open Webhooks (left menu, or Integrations → Webhooks). If a webhook with this URL already exists, only make sure it's enabled and stop:
   ${webhookUrl}
4. Otherwise click Add Webhook, paste that URL, status Enabled, and tick the message events that exist: Message received, Session message sent, Template message sent, Message delivered, Message read, Message failed / Template message failed. Save.
5. Tell me "Webhook added".`
    : `
3. Stop there. (The webhook URL is shown in BizDock after WATI is connected.)`
}`

/** "••••••••3f9a" */
export const mask = (v: string) => (v ? `${'•'.repeat(8)}${v.slice(-4)}` : '')

/** WhatsApp providers the admin can allow; each needs its own keys */
export type WhatsAppVendor = 'wati' | 'interakt' | 'hellorix' | 'dovesoft' | 'aisensy' | 'meta'
export const WHATSAPP_VENDORS: Record<WhatsAppVendor, { label: string; fields: ProviderField[] }> = {
  wati: {
    label: 'WATI',
    fields: [
      { key: 'api_endpoint', label: 'API endpoint', required: true, placeholder: 'https://live-mt-server.wati.io/123456', hint: 'WATI → API Docs → API Endpoint' },
      { key: 'access_token', label: 'Access token', secret: true, required: true, hint: 'WATI → API Docs → Access Token (without “Bearer”)' },
      { key: 'business_number', label: 'WhatsApp business number', placeholder: '+91 98765 43210', hint: 'Read from WATI when connected; change it here if needed.' },
      { key: 'is_default', label: 'Default account', options: ['No', 'Yes'], hint: 'Picked first in templates, chats, campaigns and workflow steps.' },
    ],
  },
  interakt: {
    label: 'Interakt',
    fields: [
      { key: 'api_key', label: 'Secret key', secret: true, required: true, hint: 'Interakt → Settings → Developer Setting → Secret Key (copy it as shown).' },
      { key: 'business_number', label: 'WhatsApp business number', placeholder: '+91 98765 43210', hint: 'Optional: shown in BizDock to tell your WhatsApp accounts apart.' },
      { key: 'is_default', label: 'Default account', options: ['No', 'Yes'], hint: 'Picked first in templates, chats, campaigns and workflow steps.' },
    ],
  },
  hellorix: {
    label: 'HelloRix',
    fields: [
      { key: 'api_key', label: 'API key', secret: true, required: true, placeholder: 'hlx_live_…', hint: 'HelloRix → Settings → API keys. The key needs broadcasts.send and broadcasts.view.' },
      { key: 'business_number', label: 'WhatsApp business number', placeholder: '+91 98765 43210', hint: 'Read from HelloRix when connected. Type a number only to send from that one (when HelloRix has several).' },
      { key: 'is_default', label: 'Default account', options: ['No', 'Yes'], hint: 'Picked first in templates, chats, campaigns and workflow steps.' },
    ],
  },
  dovesoft: {
    label: 'Dovesoft',
    fields: [
      { key: 'api_key', label: 'API key', secret: true, required: true },
      { key: 'business_number', label: 'WhatsApp business number', required: true, placeholder: '+91 98765 43210' },
    ],
  },
  aisensy: {
    label: 'AiSensy',
    fields: [
      { key: 'api_key', label: 'API key', secret: true, required: true, hint: 'AiSensy → Manage → API key' },
      { key: 'business_number', label: 'WhatsApp business number', required: true, placeholder: '+91 98765 43210' },
    ],
  },
  meta: {
    label: 'Meta (Cloud API)',
    fields: [
      { key: 'phone_number_id', label: 'Phone number ID', required: true },
      { key: 'waba_id', label: 'WhatsApp Business Account ID', required: true },
      { key: 'access_token', label: 'Permanent access token', secret: true, required: true },
      { key: 'business_number', label: 'WhatsApp business number', required: true, placeholder: '+91 98765 43210' },
    ],
  },
}
