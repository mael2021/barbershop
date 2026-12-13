# Thug Style Booking App

Aplicación de reservas para barbería con integración automática con Google Calendar.

## 🚀 Características

- **Reservas en tiempo real** con verificación de disponibilidad
- **Integración automática** con Google Calendar
- **Renovación automática** de tokens de Google
- **Panel de administración** para gestionar citas
- **Interfaz moderna** y responsive

## 🔧 Configuración

### 1. Variables de Entorno

Configura estas variables en tu proyecto de Supabase:

```bash
# Google OAuth
GOOGLE_CLIENT_ID=tu_google_client_id
GOOGLE_CLIENT_SECRET=tu_google_client_secret

# Supabase (ya configuradas por defecto)
VITE_SUPABASE_URL=tu_supabase_url
VITE_SUPABASE_ANON_KEY=tu_supabase_anon_key
```

### 2. Base de Datos

Ejecuta este SQL en tu base de datos de Supabase:

```sql
-- Tabla para tokens de usuario específico
CREATE TABLE public.google_auth_tokens (
  user_id uuid NOT NULL UNIQUE,
  token text,
  refresh_token text,
  id bigint NOT NULL DEFAULT nextval('google_auth_tokens_id_seq'::regclass),
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  CONSTRAINT google_auth_tokens_pkey PRIMARY KEY (id),
  CONSTRAINT google_auth_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id)
);

-- Tabla para tokens globales del sistema
CREATE TABLE public.google_calendar_tokens (
  token text,
  refresh_token text,
  id integer NOT NULL DEFAULT 1 CHECK (id = 1),
  updated_at timestamp with time zone DEFAULT now(),
  created_at timestamp with time zone DEFAULT now(),
  CONSTRAINT google_calendar_tokens_pkey PRIMARY KEY (id)
);

-- Tabla para reservas
CREATE TABLE public.reservations (
  id bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  services ARRAY NOT NULL,
  date date NOT NULL,
  time text NOT NULL,
  customer_name text NOT NULL,
  phone text NOT NULL,
  email text NOT NULL,
  created_at timestamp with time zone DEFAULT now(),
  status text DEFAULT 'confirmed'::text,
  CONSTRAINT reservations_pkey PRIMARY KEY (id)
);
```

### 3. Desplegar Función Edge

```bash
# Desde la raíz del proyecto
cd supabase/functions/store-google-token
chmod +x deploy.sh
./deploy.sh
```

O manualmente:

```bash
supabase functions deploy store-google-token
```

Para habilitar el autocompletado de contactos guardados en el navegador, despliega también `booking-contact`.

```bash
supabase functions deploy booking-contact
```

### Acceso al panel de administración

Desde la raíz del proyecto, inicia sesión con `supabase login` con una cuenta que tenga acceso al proyecto vinculado.
Genera un código nuevo con `openssl rand -hex 24` y guárdalo para entrar a `/admin`.
Pégalo al ejecutar `read`. Supabase verifica este código antes de autorizar la eliminación de reservas.

```bash
read -rs adminAccessCode
supabase secrets set "ADMIN_ACCESS_CODE=$adminAccessCode"
unset adminAccessCode
supabase functions deploy admin-reservations --use-api
```

Publica el frontend después de desplegar la función. Si marcas «Recordar mi sesión», el navegador guarda la sesión hasta 12 horas.

### Cuentas de clientes y tarjeta de visitas (`/wallet`)

1. **Aplica la migración SQL** `supabase/migrations/20261212120000_customer_accounts_wallet.sql` (`supabase db push` o desde el SQL Editor).
2. **Configura Supabase Auth**:
   - En *Authentication → Providers → Email*, verifica que **Confirm email** esté activo (evita que alguien reclame citas de otro correo).
   - En *Authentication → URL Configuration*, agrega las URLs de redirección permitidas para el sitio y local (`https://<tu-dominio>/`, `https://<tu-dominio>/wallet`, `http://localhost:5174/`, `http://localhost:5174/wallet`).
3. **Restringe `store-google-token` solo al admin** y actualiza las Edge Functions antes de activar cuentas de clientes:

```bash
supabase secrets set "ADMIN_EMAILS=tu-correo-admin@gmail.com"
supabase functions deploy store-google-token
supabase functions deploy admin-reservations --use-api
```

4. **Activa la tarjeta en el frontend** definiendo `VITE_ENABLE_VISIT_CARD=true` (en `.env.local` para local o en las variables de entorno de Vercel para producción).
5. **Protección CAPTCHA gratuita (Cloudflare Turnstile):**
   - Crea un sitio gratuito en [Cloudflare Turnstile](https://dash.cloudflare.com/?to=/:account/turnstile) agregando `master-cuts.vercel.app` y `localhost`.
   - En **Supabase Dashboard → Authentication → Attack Protection**, activa **Enable Captcha protection**, elige **Turnstile** y pega tu **Secret Key**.
   - Define `TURNSTILE_SITE=<tu-site-key>` (o `VITE_TURNSTILE_SITE_KEY`) en `.env.local` y en las variables de entorno de Vercel.

## 🔄 Renovación Automática de Tokens

El sistema incluye renovación automática de tokens de Google:

### ✅ Características:

- **Detección automática** de tokens expirados
- **Renovación transparente** usando refresh tokens
- **Actualización automática** en la base de datos
- **Verificación periódica** cada 15 minutos
- **Manejo de errores** robusto

### 🔧 Cómo Funciona:

1. **Almacenamiento**: Los tokens se guardan en la base de datos
2. **Verificación**: Cada 15 minutos se verifica el estado
3. **Renovación**: Si está expirado, usa refresh token para renovar
4. **Actualización**: Guarda el nuevo token automáticamente
5. **Continuidad**: Las operaciones continúan sin interrupción

### 📊 Estados del Token:

- `valid`: Token válido, renovación automática exitosa
- `reauth_required`: Refresh token expirado, requiere reautenticación
- `error`: Error en el proceso de renovación

## 🛠️ Desarrollo

### Instalar dependencias:

```bash
npm install
```

### Ejecutar en desarrollo:

```bash
npm run dev
```

### Construir para producción:

```bash
npm run build
```

## 📱 Uso

### Para Administradores:

1. Accede a `/admin`
2. Ingresa el código de acceso
3. Vincula tu cuenta de Google Calendar
4. Gestiona citas desde el panel

### Para Clientes:

1. Consulta los precios y selecciona tus servicios.
2. Elige la fecha y un horario disponible.
3. Completa tus datos. Si elegiste recordarlos, el correo, el nombre y el teléfono se rellenan al llegar a este paso en el mismo navegador.
4. Confirma la reserva.

## 🔐 Seguridad

- **Autenticación** con Supabase Auth
- **Tokens seguros** almacenados en base de datos
- **Renovación automática** sin intervención manual
- **Verificación periódica** de estado de tokens

## 🐛 Solución de Problemas

### Token Expirado:
- El sistema detectará automáticamente y renovará
- Si falla, notificará para reautenticación manual

### Error de Conexión:
- Verifica variables de entorno
- Confirma que la función edge esté desplegada
- Revisa logs en Supabase Dashboard

## 📞 Soporte

Para problemas técnicos, revisa:
1. Logs de la función edge en Supabase
2. Estado de las variables de entorno
3. Configuración de Google OAuth
4. Estructura de la base de datos
