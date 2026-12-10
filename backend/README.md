# INKTATTO — API NestJS + MySQL

## Requisitos
- Node.js 20+ y npm.
- Docker Desktop con Docker Compose (recomendado) o MySQL 8 instalado.

## Arranque local con Docker
1. Desde la raíz, copia `.env.example` a `.env`.
2. Ejecuta `docker compose up -d mysql`.
3. Copia `backend/.env.example` a `backend/.env`.
4. Desde `backend/`, ejecuta `npm ci` y `npm run start:dev`.
5. TypeORM aplica automáticamente las migraciones pendientes al iniciar.

MySQL queda en `127.0.0.1:3306`; base `inktatto_db`; usuario `inktatto_app`. Los datos persisten en el volumen Docker `inktatto_mysql_data`. Las contraseñas de ejemplo son solo para desarrollo local.

## Variables obligatorias
La API requiere `DB_HOST`, `DB_USERNAME`, `DB_PASSWORD`, `DB_DATABASE` y `JWT_SECRET`. El secreto JWT debe ser aleatorio y tener al menos 32 caracteres. `PORT`, `DB_PORT` y `JWT_EXPIRATION` tienen valores predeterminados seguros. `CORS_ORIGIN` admite una lista separada por comas de orígenes HTTP/HTTPS; no uses `*` en producción.

## Usuarios
La eliminación administrativa con `DELETE /api/users/:id` es lógica: marca `is_active` como falso y conserva el registro y sus citas asociadas. Repetir la solicitud es seguro; una cuenta desactivada no puede iniciar sesión ni usar tokens JWT existentes.

## Migraciones
- `npm run migration:show`: lista las migraciones.
- `npm run migration:run`: aplica las pendientes.
- `npm run migration:revert`: revierte la última migración; puede borrar datos según el cambio.
La API mantiene `synchronize: false` en todos los entornos. El esquema se modifica mediante migraciones versionadas.

## Flujo de citas
Las citas recorren `pending` → `quoted` → `confirmed` → `completed`. Desde `pending` también se puede pasar a `rejected`; `cancelled` se conserva como alternativa desde `pending`, `quoted` o `confirmed`. `rejected`, `cancelled` y `completed` son estados finales. El servicio valida las transiciones; no se permiten saltos ni retrocesos. El administrador actualiza el estado con `PATCH /api/bookings/:id/status`; para pasar a `quoted` debe enviar `quotedPrice` (mayor que cero, hasta dos decimales) y `estimatedDurationMinutes` (entero positivo). Puede añadir opcionalmente `depositAmount` (de cero a `quotedPrice`) y `adminNotes` (hasta 2000 caracteres). `adminNotes` reemplaza `studioNotes` y solo se expone a administración. La duración puede ajustarse mientras la cita siga cotizada; las cotizaciones históricas sin duración deben completarse antes de confirmarse. Para pasar a `rejected` debe indicar `rejectionReason`; al pasar a `cancelled` debe indicar `cancellationReason`. El cliente cancela solicitudes pendientes con `PATCH /api/bookings/:id/cancel` enviando `{ cancellationReason }`. Los motivos no pueden estar vacíos y admiten hasta 1000 caracteres.

Las reservas registran `updated_at`, `cancelled_at` y `updated_by_id`, que identifica al usuario que realizó la última actualización; las cancelaciones hechas por el cliente o por administración guardan su actor y hora. La migración inicializa `cancelled_at` para las reservas canceladas existentes; el actor histórico queda nulo si no se conocía.

Cada reserva requiere `artistId`, que referencia a un miembro activo de `staff_members`; ya no se acepta un nombre o slug de artista en el cuerpo. La migración correspondiente vincula los nombres existentes ignorando mayúsculas y espacios externos. Si alguna reserva no tiene una coincidencia única, la migración se detiene antes de modificar datos o esquema e informa sus IDs para asignar manualmente `artist_id`.

## Jornadas y ausencias del equipo
`staff_schedules` almacena franjas semanales por trabajador: `day_of_week` usa `0` para domingo hasta `6` para sábado, y cada franja debe tener inicio anterior al fin. Se permiten varias franjas no superpuestas por día. `staff_time_off` guarda rangos inclusivos de fechas para bloqueos o vacaciones; los bloqueos pueden ser de día completo o de una franja en un solo día, mientras que las vacaciones siempre ocupan días completos.

Las fechas y horas de citas, jornadas y ausencias son valores de calendario del estudio en `America/Bogota` (fechas `YYYY-MM-DD` y horas locales), no instantes UTC. La validación de fechas pasadas usa el día actual de Bogotá, independientemente de la zona horaria del servidor.

Solo administración puede gestionar estas franjas con `GET/POST /api/staff/:id/schedules`, `PATCH/DELETE /api/staff/:id/schedules/:scheduleId`, y las ausencias con `GET/POST /api/staff/:id/time-off`, `PATCH/DELETE /api/staff/:id/time-off/:timeOffId`. `GET /api/staff/:id/availability?date=YYYY-MM-DD` devuelve `{ date, artistId, durationMinutes, blocks }`, donde cada bloque libre contiene `startTime` y `endTime`. Los bloques agrupan sesiones consecutivas de una hora y excluyen reservas y ausencias. El endpoint anterior `GET /api/availability/artists/:artistId?date=YYYY-MM-DD` se conserva; la creación de reservas aplica la misma validación.

## Notificaciones por correo
Configura `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE` (`true` para TLS implícito, `false` para STARTTLS), `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM` y `MAIL_STUDIO_EMAIL` en `backend/.env`. `NotificationsModule` usa Nodemailer para enviar correos separados al cliente y al estudio al crear una solicitud y al cotizar, confirmar o cancelar una cita. Los motivos y el depósito se incluyen cuando corresponden; `admin_notes` solo aparece en el correo interno. En desarrollo, si SMTP no está configurado, la API registra una advertencia y continúa; en producción las variables SMTP son obligatorias. Los fallos de entrega quedan registrados y no revierten la cita ya guardada.

Las citas confirmadas reciben un recordatorio por correo al cliente cuando faltan 24 horas o menos y todavía no han comenzado. El proceso revisa cada minuto, interpreta los horarios en `America/Bogota`, y registra envíos y reclamos temporales para evitar duplicados entre instancias; ante un fallo de entrega, libera el reclamo para reintentar.

## Formulario de contacto
`POST /api/contact` recibe `{ "name": "...", "email": "...", "message": "..." }`, valida y guarda el mensaje en `contact_messages`, y notifica a `MAIL_STUDIO_EMAIL` por SMTP con el correo del remitente como `Reply-To`. El endpoint público limita el envío a cinco solicitudes por minuto y dirección IP. La respuesta incluye `notificationSent`; si falla el correo, el mensaje ya queda guardado y la API registra el error. El formulario web usa este endpoint.

## Recuperación y cambio de contraseña
`POST /api/auth/password/forgot` recibe `{ "email": "..." }` y responde de forma genérica para no revelar si la cuenta existe. Si la cuenta está activa, envía un token aleatorio de un solo uso por correo; el token vence en 60 minutos y en la base de datos solo se guarda su hash. `POST /api/auth/password/reset` recibe `{ "token": "...", "newPassword": "..." }` para restablecerla. El usuario autenticado puede cambiar la contraseña con `PATCH /api/auth/password`, enviando `{ "currentPassword": "...", "newPassword": "..." }`; el cambio exige la contraseña actual e invalida cualquier token de recuperación pendiente. Las contraseñas nuevas deben tener entre 8 y 72 caracteres.

El inicio de sesión y el registro permiten hasta cinco solicitudes por minuto y dirección IP. Helmet aplica cabeceras HTTP de seguridad en la API.

## Anticipos con Wompi
Configura `WOMPI_PUBLIC_KEY`, `WOMPI_INTEGRITY_SECRET` y `WOMPI_EVENTS_SECRET` en `backend/.env`, usando llaves de sandbox (`pub_test_...`) durante pruebas. En el Dashboard de Wompi registra como URL de eventos `https://<dominio-api>/api/payments/wompi/events` para el ambiente correspondiente. `WOMPI_REDIRECT_URL` es opcional; si se omite, el checkout vuelve al origen configurado en `CORS_ORIGIN` y abre `/profile?payment=returned`.

Al cotizar una solicitud, administración puede definir un anticipo. El cliente autenticado inicia el pago con `POST /api/bookings/:id/deposit-payment`; la API calcula el monto y la firma de integridad, y devuelve una URL del checkout alojado de Wompi. Wompi notifica el resultado a la URL de eventos. La API valida el checksum con `WOMPI_EVENTS_SECRET`, referencia, moneda y monto; solo una transacción `APPROVED` que coincide con la cotización confirma automáticamente la cita. La redirección del navegador nunca se considera comprobante de pago. Una cita con anticipo no se puede confirmar mediante el endpoint administrativo hasta que el pago esté aprobado.

La tabla `booking_deposit_payments` conserva referencias e intentos para permitir reintentos tras pagos rechazados. El webhook es idempotente para eventos repetidos. Los reembolsos no se ejecutan automáticamente; cualquier devolución por cancelación debe gestionarse en Wompi y conciliarse manualmente. Antes de recibir pagos reales, valida webhooks con sandbox y configura llaves y URL de eventos de producción.

## Imágenes de referencia para citas
`POST /api/bookings` requiere autenticación y acepta `multipart/form-data` con los campos de la cita y entre una y cinco imágenes en el campo repetido `referenceImages`. Cada imagen debe ser JPEG/JPG, PNG o WebP de hasta 5 MB; los archivos ausentes, de otro tipo o más grandes se rechazan con HTTP 400. La API valida MIME, firma del archivo y tamaño, y limita la carga multipart. Las citas históricas sin imágenes siguen siendo válidas. Las imágenes nuevas se guardan en Cloudinary como recursos `authenticated`; sus URLs firmadas, con expiración de cinco minutos, se devuelven en `images` solo al propietario (`GET /api/bookings/mine`) o al administrador (`GET /api/bookings`). También se pueden renovar mediante `GET /api/bookings/:bookingId/images/:imageId/url`, que comprueba la propiedad o el rol de administrador. Se persisten en `booking_reference_images` con relación uno a muchos con `bookings`. Configura `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` y `CLOUDINARY_API_SECRET` en `backend/.env`; al intentar subir imágenes sin configuración, la API responde con error explícito. En producción, las credenciales de Cloudinary son obligatorias.

## Crear la cuenta administradora inicial
Define temporalmente `ADMIN_EMAIL`, `ADMIN_PASSWORD` (12–72 caracteres) y `ADMIN_FULL_NAME` en PowerShell, ejecuta `npm run admin:create` y luego elimina las variables. El comando crea o actualiza esa cuenta con bcrypt y rol admin; no hay endpoint público para elevar privilegios.

```powershell
$env:ADMIN_EMAIL = "tu-correo@ejemplo.com"
$env:ADMIN_FULL_NAME = "Administrador INKTATTO"
$env:ADMIN_PASSWORD = "usa-una-clave-larga-y-unica"
npm run admin:create
Remove-Item Env:ADMIN_EMAIL, Env:ADMIN_FULL_NAME, Env:ADMIN_PASSWORD
```

## Pruebas
```powershell
npm ci
npm run lint
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

## Documentación Swagger
En desarrollo o staging, la documentación interactiva está disponible en `http://localhost:3001/api/docs`. El esquema JSON y YAML están en `/api/docs-json` y `/api/docs-yaml`. Swagger usa autenticación Bearer y solo se habilita fuera de `NODE_ENV=production`.
