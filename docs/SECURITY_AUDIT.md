# Auditoría de seguridad — ViralHighlight

**Fecha:** 2026-12-24
**Alcance:** código en árbol de trabajo (incluye cambios sin commitear: `proxy.ts`, `components/analytics-provider.tsx`, `app/[locale]/layout.tsx`, `next.config.mjs`, `components/client-pulsetrack.tsx`). Rama `main`, último commit `0bb24ba`.
**Modo:** solo lectura. Sin cambios de código, datos, configuración ni despliegues. Sin pruebas activas (ver Cobertura).
**Historial:** primera auditoría en este fichero. No existía informe previo.

---

## 1. Riesgo global

**Medio-alto.** Hay un fallo de lógica de pago explotable si la cuenta Stripe tiene precios recurrentes distintos a los previstos (SEC-001). Hay un filtro de dominios roto en el proxy de vídeo que se confirma en código (SEC-002). Los controles de base (firma de webhooks, secretos que fallan cerrados, descuento de créditos atómico, auth de crons) están bien.

## 2. Cinco problemas principales

1. **SEC-001 (ALTA, PROBABLE):** `POST /api/stripe/checkout` acepta `priceId` del cliente sin lista blanca. Cualquier precio recurrente de la cuenta da plan Pro y créditos.
2. **SEC-002 (ALTA, CONFIRMADO):** regex de host de `/api/video-proxy` sin anclaje final. `a.tiktok-cdn.evil.com` pasa el filtro.
3. **SEC-003 (MEDIA, PROBABLE):** límite de invitado en `/api/tools/generate` usa la primera IP de `X-Forwarded-For`, controlada por el cliente. Abuso de coste en IA sin gastar créditos.
4. **SEC-004 (MEDIA, CONFIRMADO):** sin rate limit en login ni en `/api/checkout`, y el rate limiter es en memoria por instancia.
5. **SEC-005 (MEDIA, CONFIRMADO):** CSP con `'unsafe-inline'` y `'unsafe-eval'` en `script-src`. Reduce la protección frente a XSS.

## 3. Entradas y controles

| Entrada | Auth | Autorización | Validación | Rate limit |
|---|---|---|---|---|
| `/api/auth/[...nextauth]` (login credenciales) | n/a | n/a | zod parcial | **No** (SEC-004) |
| `/api/auth/signup` | pública | n/a | zod | sí (`consumeRateLimit`) |
| `/api/checkout` | **No** | n/a | **Mínima** | **No** (SEC-004) |
| `/api/stripe/checkout` | sesión | `userId` de sesión | **Falla** (SEC-001) | No |
| `/api/stripe/portal` | sesión | customer de sesión | body sin validar (solo `locale`) | No |
| `/api/stripe/webhook` | firma Stripe | n/a | firma verificada | n/a |
| `/api/cron/*` (5 rutas) | `CRON_SECRET` (timing-safe, falla cerrado) | n/a | n/a | n/a |
| `/api/admin/credits-reset-status` | `ADMIN_SECRET` | n/a | n/a | No. Devuelve emails (SEC-010) |
| `/api/tools/generate` | sesión o invitado | créditos atómicos | zod + tamaños máx. | 20/min por usuario en memoria |
| `/api/tools/generate` modo invitado | **No** | límite por IP (`guest_usage`) | — | **Bypass por XFF** (SEC-003) |
| `/api/viral-library/*`, `/api/history`, `/api/credits/usage`, `/api/survey/submit` | sesión | por `session.user.id` | parcial | No |
| `/api/video-proxy` | **No** | allowlist de host | URL del query | **No** (SEC-002) |
| `/api/img` | **No** | allowlist anclada | URL del query | **No**; sin tope de tamaño (SEC-011) |
| `/api/reviews` GET | **No** (público) | — | — | No |
| `/api/reviews` POST | **No** | — | `comment` sin longitud máx. | **No** (SEC-008) |
| `/api/trend-engine/trends` | **No** (datos demo) | — | — | No |
| `/api/trend-engine/generate-ideas`, `/api/viral-library/generate-ideas` | sesión | créditos | zod | No |
| `/api/viral-radar/*` (≈30 rutas) | varias | ver SEC-009 | parcial | No |

**Bloqueo de `/api/viral-radar/*`:** `proxy.ts` responde 404 a esas rutas por `VIRAL_RADAR_PATH`. La protección depende de una sola capa (SEC-009).

Server actions: ninguna (`"use server"` no aparece).
Subidas de ficheros: no hay endpoint de subida detectado.

## 4. Hallazgos

Formato: estado. CVSS 3.1 estimado. Sin valores de secretos.

### SEC-001 — Compra de cualquier precio Stripe otorga Pro
- **Severidad:** ALTA. **CVSS:** 7.5 (AV:N/AC:L/PR:L/UI:N/S:U/C:N/I:H/A:N). **CWE:** CWE-639 / CWE-840 (lógica de negocio).
- **Estado:** PROBABLE. Falta: listar los precios de la cuenta Stripe (no lo hice, es prod).
- **Archivo:** `app/api/stripe/checkout/route.ts:13` (`priceId` del body), `:32` (`isCreditPack` solo compara con el pack), `:35-47` (`line_items: [{ price: priceId }]`). Confirmación en `app/api/stripe/webhook/route.ts:51-58`: `plan='pro'` y créditos según estado de la suscripción, no del precio.
- **Explotación:** usuario autenticado hace `POST /api/stripe/checkout {"priceId":"<price recurrente barato u otro de la cuenta>"}`, paga, el webhook marca `pro` y acredita `PRO_MONTHLY_CREDITS`.
- **Impacto:** acceso Pro sin pagar el precio previsto. Pérdida de ingresos.
- **Corrección:** validar `priceId` contra `{STRIPE_PRICE_MONTHLY, STRIPE_PRICE_YEARLY, CREDIT_PACK_PRICE_ID}` antes de crear la sesión. Rechazar el resto con 400.
- **Test de regresión:** `POST` con priceId no permitido → 400 y sin llamada a `stripe.checkout.sessions.create` (mock).

### SEC-002 — Filtro de host del video-proxy eludible
- **Severidad:** ALTA. **CVSS:** 7.1 (AV:N/AC:L/PR:N/UI:N/S:C/C:L/I:N/A:H). **CWE:** CWE-20 (validación), CWE-918 (SSRF/open proxy).
- **Estado:** CONFIRMADO a nivel de regex (prueba offline en memoria, sin red ni app). Pendiente: prueba end-to-end (bloqueada, ver Cobertura).
- **Archivo:** `app/api/video-proxy/route.ts:16`: `/\.tiktok-cdn\./` sin `$`.
- **Explotación:** `GET /api/video-proxy?url=https://a.tiktok-cdn.evil.com/v.mp4` → la app hace fetch a `evil.com` con Referer de instagram.com. Open relay sin autenticación; también sigue redirecciones (`fetch` por defecto).
- **Impacto:** uso de la app como relay y coste de egress. Riesgo de SSRF limitado a hosts externos (runtime edge).
- **Corrección:** anclar el host: `/^(?:[a-z0-9-]+\.)*tiktok-cdn\.(?:com|net)$/` o lista de hosts exactos. Usar `redirect: 'manual'` o validar cada salto.
- **Test de regresión:** unitario sobre `isAllowed` con `a.tiktok-cdn.evil.com` → false; `v16.tiktokcdn.com` → true.

### SEC-003 — Límite de invitado eludible con X-Forwarded-For
- **Severidad:** MEDIA. **CVSS:** 5.3. **CWE:** CWE-348 (confianza en cabecera), CWE-770.
- **Estado:** PROBABLE. Falta: confirmar cómo Vercel reescribe `X-Forwarded-For` en el despliegue real.
- **Archivo:** `app/api/tools/generate/route.ts:164-170` (IP = primer valor de `x-forwarded-for`); `lib/rate-limit.ts:27-33` (mismo patrón). `guest_usage` persiste por IP.
- **Explotación:** enviar `X-Forwarded-For: <IP aleatoria>` por petición. Cada IP falsa tiene su cuota de invitado. Coste de IA sin tope.
- **Corrección:** usar la IP que pone la plataforma (`request.ip` o `x-vercel-forwarded-for`, no la primera de XFF). Límite adicional por fingerprint.

### SEC-004 — Sin rate limit en login y /api/checkout; limiter en memoria
- **Severidad:** MEDIA. **CVSS:** 5.3. **CWE:** CWE-307, CWE-770.
- **Estado:** CONFIRMADO.
- **Archivos:** `lib/auth.ts:16-36` (`authorize` sin límite). `app/api/checkout/route.ts:4-34` (sin auth ni límite; crea sesiones de Stripe por cada petición). `lib/rate-limit.ts:1-3` (en memoria, por instancia; comentario del propio fichero lo admite).
- **Explotación:** fuerza bruta de contraseña sobre `/api/auth/callback/credentials` (bcrypt cost 12 frena, no impide). Abuso de `/api/checkout` para llenar Stripe con sesiones.
- **Corrección:** límite por email+IP en `authorize`; rate limit persistente (tabla Neon o Upstash) para login y `/api/checkout`; tope en `amount`.

### SEC-005 — CSP permite inline y eval en scripts
- **Severidad:** MEDIA. **CVSS:** 4.8. **CWE:** CWE-693, CWE-79 (defensa en profundidad).
- **Estado:** CONFIRMADO.
- **Archivo:** `next.config.mjs:38` (`script-src 'self' 'unsafe-inline' 'unsafe-eval' …`).
- **Impacto:** cualquier XSS futuro se ejecuta sin que la CSP lo bloquee.
- **Corrección:** CSP con nonces por petición (middleware/proxy). Quitar `unsafe-eval` si el bundle lo permite.

### SEC-006 — Pulsetrack añadido sin revisión de CSP ni de origen
- **Severidad:** BAJA. **Estado:** CONFIRMADO (cambio sin commitear).
- **Archivo:** `next.config.mjs` (origen de `NEXT_PUBLIC_PULSETRACK_API` añadido a `script-src` y `connect-src`), `components/client-pulsetrack.tsx`.
- **Nota:** la clave `pt_…` es pública por diseño, pero queda en `.env.local` (gitignored). Confirmar que `NEXT_PUBLIC_PULSETRACK_API` en producción usa HTTPS.

### SEC-007 — Enumeración de usuarios en signup
- **Severidad:** BAJA. **CVSS:** 3.7. **CWE:** CWE-204.
- **Estado:** CONFIRMADO. **Archivo:** `app/api/auth/signup/route.ts:44-47` (409 `email_in_use`).
- **Corrección:** respuesta genérica ("revisa tu email") y email de aviso si ya existe. No hay flujo de reset de contraseña en el código (no aplica).

### SEC-008 — /api/reviews POST abierto y sin tope de longitud
- **Severidad:** BAJA. **CVSS:** 3.1. **CWE:** CWE-20, CWE-770.
- **Estado:** CONFIRMADO. **Archivo:** `app/api/reviews/route.ts:19-29` (`comment` sin máximo; `rating` sin tipo numérico; sin auth ni rate limit). Cada POST reenvía el texto a Telegram.
- **Explotación:** spam de reseñas y de mensajes al bot de Telegram; tablas llenas.
- **Corrección:** zod (`rating` int 1-5, `comment` 1-1000), rate limit por IP.

### SEC-009 — Rutas viral-radar sin autorización por objeto (latente)
- **Severidad:** MEDIA (latente; BAJA en producción actual). **CWE:** CWE-639 (IDOR).
- **Estado:** PROBABLE en código; mitigado por `proxy.ts` (`VIRAL_RADAR_PATH` → 404).
- **Archivos:** `app/api/viral-radar/posts/route.ts:126-213`: `accountId` del body sin comprobar que pertenece al usuario (el GET sí filtra por `ta.user_id`). `app/api/viral-radar/analyze/route.ts:14` sin auth (`SELECT * FROM posts WHERE id = ${postId}`). `browse-account/*`, `discover/route.ts`, `video-url/route.ts` sin auth.
- **Corrección:** eliminar las rutas no usadas o aplicar auth y ownership en cada una. No depender solo del proxy.

### SEC-010 — Endpoint admin devuelve emails de usuarios
- **Severidad:** BAJA. **CVSS:** 4.3. **CWE:** CWE-200.
- **Estado:** CONFIRMADO en código. Protección: `ADMIN_SECRET` debe existir en producción; falla cerrado si falta (`lib/auth/secret.ts:8`). **ADMIN_SECRET no está en `.env.local`**; valor en producción no verificado.
- **Archivo:** `app/api/admin/credits-reset-status/route.ts:12-25`.
- **Corrección:** no devolver email; devolver id y conteos. Comparar con `ADMIN_SECRET` distinto de `CRON_SECRET`.

### SEC-011 — /api/img sin tope de tamaño
- **Severidad:** BAJA. **CWE:** CWE-770. **Estado:** CONFIRMADO (lectura de código).
- **Archivo:** `app/api/img/route.ts:38` (`res.arrayBuffer()` sin límite). Host allowlist anclada (correcto).
- **Corrección:** comprobar `content-length` y cortar lectura por encima de ~5 MB.

### SEC-012 — Dependencias con CVE reportados
- **Severidad:** ALTA si son alcanzables (no evaluado). **Estado:** PROBABLE; alcance sin confirmar.
- **Evidencia:** `npm audit --omit=dev`: 44 vulnerabilidades (2 críticas, 10 altas, 28 moderadas, 4 bajas). Críticas/altas nombradas: `@sentry/nextjs` (crítica), `cross-spawn` (crítica), `@ai-sdk/provider-utils`, `@ai-sdk/react`, `@ai-sdk/ui-utils`, `ai`, `openai`, `zod`, `form-data`, `brace-expansion`, `browserslist`, `jsondiffpatch` (altas).
- **Next.js:** `16.4.1`. El build muestra `SecurityFatalError: Your version of Next.js is affected by a known security vulnerability`; prerender completo (2345/2345), exit 1. Build no limpio.
- **Corrección:** `npm audit` con revisión por paquete; subir Next a versión sin advisory; revisar si `cross-spawn` y `form-data` son alcanzables.

### SEC-013 — Entorno local apunta a una BD Neon no verificada como test
- **Severidad:** INFO / operativa. **Estado:** CONFIRMADO.
- **Evidencia:** `.env.local` → `DATABASE_URL` con host `ep-green-art-…-pooler.c-2.eu-central-1.aws.neon.tech`. No hay indicio de que sea rama de test.
- **Impacto:** el servidor local de producción (`next start` en 3100, usado para pruebas de GA y cookies) escribe en esa BD. Las pruebas activas se han bloqueado por esta razón.
- **Corrección:** separar `.env.local` (BD de desarrollo/rama Neon de prueba) de claves de producción.

### SEC-014 — Secretos: sin hallazgos en git
- **Severidad:** INFO. **Estado:** verificado.
- **Evidencia:** `git ls-files` no contiene `.env*` reales (solo `.env.example`). Búsqueda en todo el historial de `sk_live_`, `pk_live_`, `AKIA…`, `ghp_…`, `AIza…`: sin coincidencias. `sk_test_`/`whsec_` aparecen en `tests/setup.ts` (valores de test, no verificados como reales) y en `.env.example`.
- **Nota:** gitleaks no está instalado; la búsqueda fue por patrones.

### SEC-015 — JSON-LD con JSON.stringify dentro de <script>
- **Severidad:** INFO. **Archivo:** `components/JsonLd.tsx` (7 usos). Si algún campo viene del usuario, `</script>` podría romper el script. **Estado:** PROBABLE-no-explotable (campos revisados parecen estáticos). Corrección barata: escapar `<` como `\u003c`.

### SEC-016 — Renderer de markdown del blog sin sanitizar verificado
- **Severidad:** INFO. **Archivo:** `app/[locale]/blog/[slug]/page.tsx:164` (`dangerouslySetInnerHTML` con `renderMarkdown`). El contenido es estático (`lib/blog/`). No verifiqué si `renderMarkdown` escapa HTML. Riesgo solo si un post incluye input de usuario.

## 5. Controles verificados (sin hallazgos)

- Webhook de Stripe verifica firma (`constructEvent`) antes de cualquier efecto. Idempotencia del pack por `inserted`.
- Secretos de cron y admin: `isValidSecret` con hash SHA-256 + `timingSafeEqual`, falla cerrado si no hay secreto, parseo Bearer estricto.
- Descuento de créditos atómico: `UPDATE … WHERE credits + pack ≥ cost`, sin carrera TOCTOU.
- Consultas SQL parametrizadas (tagged templates de Neon). No hay `sql.unsafe`.
- No hay server actions ni `dangerouslySetInnerHTML` con input de usuario confirmado.
- `stripe/portal` y `stripe/checkout` usan el `customer` de la sesión, no del body.
- `survey/submit` toma `userId` de la sesión.
- `viral-radar/accounts`, `my-accounts`, `my-accounts/analyze`: filtro `user_id = session.user.id` en UPDATE/DELETE.
- Cabeceras: HSTS, X-Frame-Options DENY, `hideSourceMaps: true` (sin source maps públicos).
- `robots.txt` bloquea `/api/` y `/dashboard/`.

## 6. Refutados

- "Crons sin auth": refutado. Los cinco crons usan `isValidSecret`.
- "Webhook sin firma": refutado.
- "Descuento de créditos con carrera": refutado (UPDATE condicional atómico).
- "IDOR en my-accounts": refutado.

## 7. Controles ISO 27001 / ISO 5055

| Control | Estado | Ref |
|---|---|---|
| A.5.15 control de acceso | Parcial: SEC-001, SEC-004, SEC-009 | |
| A.5.17 autenticación | Parcial: sin rate limit en login | SEC-004 |
| A.8.3 restricción de acceso a info | Parcial: admin con PII | SEC-010 |
| A.8.9 gestión de configuración | Parcial: CSP y deps | SEC-005, SEC-012 |
| A.8.12 prevención de fuga de datos | OK en git, pendiente en prod | SEC-014 |
| A.8.24 criptografía/secretos | OK en código | §5 |
| A.8.25 desarrollo seguro | Parcial: test regresión de seguridad ausente | §4 |
| A.8.28 codificación segura | Falla en validación de host y priceId | SEC-001, SEC-002 |
| ISO 5055 (CWE críticos) | CWE-20, CWE-639, CWE-918, CWE-348 | §4 |

## 8. Plan

**Inmediato (hoy):**
1. SEC-001: lista blanca de `priceId`. Revisar en Stripe los precios recurrentes activos de la cuenta.
2. SEC-002: anclar regex del video-proxy y test unitario.
3. Separar `DATABASE_URL` de desarrollo de la BD de producción (SEC-013).

**7 días:**
4. SEC-003: IP de confianza de la plataforma para el invitado.
5. SEC-004: rate limit persistente en login y `/api/checkout`.
6. SEC-012: subir Next y revisar `@sentry/nextjs`, `cross-spawn`, `zod`, `ai`, `openai`.
7. SEC-008: zod y límite en `/api/reviews`.

**30 días:**
8. SEC-005: CSP con nonces.
9. SEC-009: eliminar o asegurar las rutas viral-radar no usadas.
10. SEC-007, SEC-010, SEC-011: enumeración, PII en admin, tope de `/api/img`.
11. Instalar semgrep y gitleaks, y ejecutarlos en CI.

## 9. Cobertura

**Revisado:**
- Inventario completo de 46 rutas API (matriz auth/validación/rate limit).
- Rutas de pago, webhook, crons, admin, invitado, proxies de medios, reviews.
- Auth: `lib/auth.ts`, signup, cookies JWT, rate limiter.
- Secretos: lista de variables (sin valores), `git ls-files`, búsqueda de patrones en historial.
- `npm audit --omit=dev`.
- Cabeceras y CSP en `next.config.mjs`.
- Cambios sin commitear.

**No revisado, y por qué:**
- **Pruebas activas (anónimo, rol inferior, otro usuario):** no ejecutadas. El entorno local apunta a una BD Neon que no está confirmada como test (SEC-013). Tampoco se han hecho pruebas en producción.
- **semgrep y gitleaks:** no instalados. No se instalaron, como se pidió.
- **Stripe real:** no se listaron precios de la cuenta (es prod). SEC-001 queda PROBABLE por eso.
- **Vercel (cabeceras reales de `X-Forwarded-For`, env de producción, ADMIN_SECRET):** no accesible en modo solo lectura desde aquí. Puede confirmarse con curl GET a páginas públicas.
- **Logs de PII y retención:** no revisados (Sentry, Betterstack, `console.log` con emails).
- **Pipeline CI/CD (`.github/workflows`, permisos):** no revisado.
- **instagram-service:** fuera de alcance del repo principal.
- **Prompt injection en IA:** solo se revisó que `niche` pasa a SQL parametrizado. No se revisaron los prompts de `lib/ai/generate.ts` ni las herramientas que pueda invocar el modelo.
- **Lógica de subidas y CORS:** no hay subidas; CORS no revisado en detalle.
- **Borrado de datos (RGPD):** `cleanup-inactive` existe, no se verificó qué borra.

## 10. Notas de la sesión

- Revisión incluye cambios sin commitear de `proxy.ts` (exención de bots del filtro de UA sospechosa) y `components/analytics-provider.tsx` (consentimiento por defecto `granted`). No hay regresión de seguridad detectada en ellos.
- `proxy.ts`: la exención de bots no abre nada nuevo; el matcher excluye `/api/` salvo `viral-radar`.
