import { db } from '@/lib/supabase'
import { mode } from './api.js'

// the creator pages use the CRM's own login
mode.login = async () => (await db().auth.getSession()).data.session?.access_token ?? ''
