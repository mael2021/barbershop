import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Create Supabase client
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const supabase = createClient(supabaseUrl, supabaseServiceKey)

    const { action, reservationId, token: googleToken, refresh_token, event_data, timeMin, timeMax, timeZone, event_id } = await req.json()

    // Function to refresh Google token
    async function refreshGoogleToken(refreshToken: string) {
      const response = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
          client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
          refresh_token: refreshToken,
          grant_type: 'refresh_token',
        }),
      })

      if (!response.ok) {
        if (response.status === 400 || response.status === 401) {
          throw new Error('ADMIN_REAUTH_REQUIRED')
        }
        throw new Error(`Failed to refresh token: ${response.statusText}`)
      }

      const data = await response.json()
      return {
        access_token: data.access_token,
        expires_in: data.expires_in,
        token_type: data.token_type
      }
    }

    // Function to check if token is expired
    function isTokenExpired(token: string): boolean {
      try {
        const payload = JSON.parse(atob(token.split('.')[1]))
        const currentTime = Math.floor(Date.now() / 1000)
        return payload.exp < currentTime
      } catch {
        return true // Google OAuth access tokens (ya29.*) no son JWT: refrescar cuando haya refresh_token
      }
    }

    // Function to get valid token (with automatic refresh)
    async function getValidToken(userId?: string) {
      let tokenRow: { token: string | null; refresh_token: string | null } | null = null
      let ownerUserId: string | null = null

      if (userId) {
        const { data } = await supabase
          .from('google_auth_tokens')
          .select('token, refresh_token')
          .eq('user_id', userId)
          .maybeSingle()
        if (data?.token || data?.refresh_token) {
          tokenRow = data
          ownerUserId = userId
        }
      }

      if (!tokenRow) {
        const { data: globalTokens } = await supabase
          .from('google_calendar_tokens')
          .select('token, refresh_token')
          .eq('id', 1)
          .maybeSingle()
        if (globalTokens?.token || globalTokens?.refresh_token) {
          tokenRow = globalTokens
        }
      }

      if (!tokenRow) {
        const { data: latestAdminToken } = await supabase
          .from('google_auth_tokens')
          .select('user_id, token, refresh_token')
          .not('refresh_token', 'is', null)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle()
        if (latestAdminToken?.token || latestAdminToken?.refresh_token) {
          tokenRow = { token: latestAdminToken.token, refresh_token: latestAdminToken.refresh_token }
          ownerUserId = latestAdminToken.user_id
        }
      }

      if (!tokenRow?.token && !tokenRow?.refresh_token) {
        throw new Error('ADMIN_REAUTH_REQUIRED')
      }

      if (!tokenRow.token || isTokenExpired(tokenRow.token)) {
        if (!tokenRow.refresh_token) {
          if (tokenRow.token) return tokenRow.token
          throw new Error('ADMIN_REAUTH_REQUIRED')
        }

        const newTokens = await refreshGoogleToken(tokenRow.refresh_token)
        const nowIso = new Date().toISOString()

        if (ownerUserId) {
          await supabase
            .from('google_auth_tokens')
            .upsert({
              user_id: ownerUserId,
              token: newTokens.access_token,
              refresh_token: tokenRow.refresh_token,
              updated_at: nowIso,
            })
        } else {
          await supabase
            .from('google_calendar_tokens')
            .update({
              token: newTokens.access_token,
              updated_at: nowIso,
            })
            .eq('id', 1)
        }

        return newTokens.access_token
      }

      return tokenRow.token
    }

    // Ruta segura para reservas de clientes: crea el evento construyéndolo desde la fila
    // confirmada recién creada en public.reservations (evita spam sin pedir sesión admin).
    if (action === 'create_event' && reservationId !== undefined && reservationId !== null) {
      const idStr = String(reservationId).trim()
      if (!/^[1-9]\d{0,18}$/.test(idStr)) {
        return new Response(
          JSON.stringify({ error: 'ID de reserva inválido' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const { data: reservation, error: resError } = await supabase
        .from('reservations')
        .select('id, services, date, time, customer_name, phone, status, created_at')
        .eq('id', idStr)
        .maybeSingle()

      if (resError || !reservation || reservation.status !== 'confirmed') {
        return new Response(
          JSON.stringify({ error: 'Reserva no encontrada' }),
          { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const createdMs = reservation.created_at ? Date.parse(reservation.created_at) : NaN
      if (Number.isFinite(createdMs) && Date.now() - createdMs > 10 * 60 * 1000) {
        return new Response(
          JSON.stringify({ error: 'La ventana de sincronización de esta reserva venció' }),
          { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }

      const timeMatch = String(reservation.time).match(/(\d+):(\d+)\s*(AM|PM)/i)
      if (!timeMatch) {
        return new Response(
          JSON.stringify({ error: 'Formato de hora inválido' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      }
      const [, hoursStr, minutesStr, periodRaw] = timeMatch
      const period = periodRaw.toUpperCase()
      let hour = parseInt(hoursStr, 10)
      if (period === 'AM' && hour === 12) hour = 0
      if (period === 'PM' && hour !== 12) hour += 12
      const minute = parseInt(minutesStr, 10)
      const endHour = (hour + 1) % 24
      const servicesList: string[] = Array.isArray(reservation.services) ? reservation.services : []

      const verifiedEvent = {
        summary: `Cita: ${servicesList.join(', ')}`,
        description: `Cliente: ${reservation.customer_name}\nTeléfono: ${reservation.phone}`,
        ...(servicesList.includes('Desvanecido + Lavado de Auto') && { colorId: '6' }),
        start: {
          dateTime: `${reservation.date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`,
          timeZone: 'America/Mexico_City',
        },
        end: {
          dateTime: `${reservation.date}T${String(endHour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00`,
          timeZone: 'America/Mexico_City',
        },
      }

      try {
        const validToken = await getValidToken()
        const calendarResponse = await fetch(
          'https://www.googleapis.com/calendar/v3/calendars/primary/events',
          {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${validToken}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(verifiedEvent),
          }
        )

        if (!calendarResponse.ok) {
          if (calendarResponse.status === 401) {
            return new Response(
              JSON.stringify({ error: 'ADMIN_REAUTH_REQUIRED' }),
              { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
          throw new Error(`Calendar API error: ${calendarResponse.statusText}`)
        }

        const createdEvent = await calendarResponse.json()
        return new Response(
          JSON.stringify(createdEvent),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
      } catch (error) {
        if (error.message === 'REAUTH_REQUIRED' || error.message === 'ADMIN_REAUTH_REQUIRED') {
          return new Response(
            JSON.stringify({ error: 'ADMIN_REAUTH_REQUIRED' }),
            { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }
        throw error
      }
    }

    // Resto de acciones (leer/borrar/vincular calendario): estrictamente solo ADMIN_EMAILS.
    const authHeader = req.headers.get('authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'No authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: userError } = await supabase.auth.getUser(token)

    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Invalid token' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    const adminEmails = (Deno.env.get('ADMIN_EMAILS') ?? '')
      .split(',')
      .map(email => email.trim().toLowerCase())
      .filter(Boolean)
    if (adminEmails.length === 0) {
      return new Response(
        JSON.stringify({ error: 'ADMIN_EMAILS no está configurado' }),
        { status: 503, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }
    if (!adminEmails.includes((user.email ?? '').toLowerCase())) {
      return new Response(
        JSON.stringify({ error: 'Esta cuenta no tiene acceso de administración' }),
        { status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    switch (action) {
      case 'store':
        if (googleToken === null && refresh_token === null) {
          // Delete tokens
          await supabase
            .from('google_auth_tokens')
            .delete()
            .eq('user_id', user.id)
          
          await supabase
            .from('google_calendar_tokens')
            .update({
              token: null,
              refresh_token: null,
              updated_at: new Date().toISOString()
            })
            .eq('id', 1)

          return new Response(
            JSON.stringify({ success: true, message: 'Tokens deleted' }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

        // Store tokens
        const { error: storeError } = await supabase
          .from('google_auth_tokens')
          .upsert({
            user_id: user.id,
            token: googleToken,
            refresh_token: refresh_token,
            updated_at: new Date().toISOString()
          })

        if (storeError) {
          throw new Error(`Failed to store tokens: ${storeError.message}`)
        }

        return new Response(
          JSON.stringify({ success: true, message: 'Tokens stored successfully' }),
          { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )

      case 'retrieve':
        try {
          const validToken = await getValidToken(user.id)
          return new Response(
            JSON.stringify({ token: validToken }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        } catch (error) {
          if (error.message === 'REAUTH_REQUIRED') {
            return new Response(
              JSON.stringify({ error: 'REAUTH_REQUIRED' }),
              { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
          throw error
        }

      case 'check_token_status':
        try {
          const validToken = await getValidToken(user.id)
          return new Response(
            JSON.stringify({ status: 'valid', token: validToken }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        } catch (error) {
          if (error.message === 'REAUTH_REQUIRED') {
            return new Response(
              JSON.stringify({ status: 'reauth_required' }),
              { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
          return new Response(
            JSON.stringify({ status: 'error', error: error.message }),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        }

      case 'get_events':
        try {
          const validToken = await getValidToken(user.id)
          
          const calendarResponse = await fetch(
            `https://www.googleapis.com/calendar/v3/calendars/primary/events?timeMin=${timeMin}&timeMax=${timeMax}&timeZone=${timeZone}`,
            {
              headers: {
                'Authorization': `Bearer ${validToken}`,
                'Content-Type': 'application/json',
              },
            }
          )

          if (!calendarResponse.ok) {
            if (calendarResponse.status === 401) {
              return new Response(
                JSON.stringify({ error: 'ADMIN_REAUTH_REQUIRED' }),
                { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
              )
            }
            throw new Error(`Calendar API error: ${calendarResponse.statusText}`)
          }

          const events = await calendarResponse.json()
          return new Response(
            JSON.stringify(events),
            { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
          )
        } catch (error) {
          if (error.message === 'REAUTH_REQUIRED' || error.message === 'ADMIN_REAUTH_REQUIRED') {
            return new Response(
              JSON.stringify({ error: 'ADMIN_REAUTH_REQUIRED' }),
              { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
            )
          }
          throw error
        }

             case 'create_event':
         try {
           const validToken = await getValidToken(user.id)
           
           const calendarResponse = await fetch(
             'https://www.googleapis.com/calendar/v3/calendars/primary/events',
             {
               method: 'POST',
               headers: {
                 'Authorization': `Bearer ${validToken}`,
                 'Content-Type': 'application/json',
               },
               body: JSON.stringify(event_data),
             }
           )

           if (!calendarResponse.ok) {
             if (calendarResponse.status === 401) {
               return new Response(
                 JSON.stringify({ error: 'ADMIN_REAUTH_REQUIRED' }),
                 { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
               )
             }
             throw new Error(`Calendar API error: ${calendarResponse.statusText}`)
           }

           const event = await calendarResponse.json()
           return new Response(
             JSON.stringify(event),
             { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
           )
         } catch (error) {
           if (error.message === 'REAUTH_REQUIRED' || error.message === 'ADMIN_REAUTH_REQUIRED') {
             return new Response(
               JSON.stringify({ error: 'ADMIN_REAUTH_REQUIRED' }),
               { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
             )
           }
           throw error
         }

       case 'delete_event':
         try {
           const validToken = await getValidToken(user.id)
           
           const calendarResponse = await fetch(
             `https://www.googleapis.com/calendar/v3/calendars/primary/events/${event_id}`,
             {
               method: 'DELETE',
               headers: {
                 'Authorization': `Bearer ${validToken}`,
                 'Content-Type': 'application/json',
               },
             }
           )

           if (!calendarResponse.ok) {
             if (calendarResponse.status === 401) {
               return new Response(
                 JSON.stringify({ error: 'ADMIN_REAUTH_REQUIRED' }),
                 { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
               )
             }
             if (calendarResponse.status === 404) {
               return new Response(
                 JSON.stringify({ success: true, message: 'Event already deleted' }),
                 { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
               )
             }
             throw new Error(`Calendar API error: ${calendarResponse.statusText}`)
           }

           return new Response(
             JSON.stringify({ success: true, message: 'Event deleted successfully' }),
             { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
           )
         } catch (error) {
           if (error.message === 'REAUTH_REQUIRED' || error.message === 'ADMIN_REAUTH_REQUIRED') {
             return new Response(
               JSON.stringify({ error: 'ADMIN_REAUTH_REQUIRED' }),
               { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
             )
           }
           throw error
         }

      default:
        return new Response(
          JSON.stringify({ error: 'Invalid action' }),
          { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
        )
    }

  } catch (error) {
    console.error('Error:', error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
}) 