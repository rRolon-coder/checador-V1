> **Fase 10 vigente.** El registro ordinario pasa a la [API web personal](CHECADO_WEB.md).
> Sustituye las referencias anteriores al canal de WhatsApp, sus credenciales,
> tareas y vinculación telefónica obligatoria. Los registros firmados se conservan.

# Operación del servidor

Antes de desplegar, ejecutar `npm run security:audit` y revisar [las dependencias de producción y los criterios de aceptación](DEPENDENCY_SECURITY.md). Los riesgos de ExcelJS siguen pendientes de decisión.

Usar la función dc de [instalación](DEPLOYMENT.md). Mantener logs con acceso restringido. Docker limita cada servicio a cinco archivos de 10 MB. No habilitar trazas de cuerpos, consultas HTTP, credenciales ni mensajes.

```bash
dc ps
dc logs --since 30m --tail 100 backend postgres caddy
dc exec -T backend node -e "fetch('http://127.0.0.1:3000/api/health/ready').then(r=>r.json()).then(console.log)"
dc exec -T postgres psql -U postgres -d checador <<'SQL'


select kind,state,count(*),min(run_at) from jobs group by kind,state;
select count(*) from checkpoints;
select status,count(*),max(created_at) from audit_exports group by status;
select installation_id,last_sequence,last_hash from chain_head;
SQL
```

Usar /api/health/live para aislar problemas del proceso. Ante readiness fallida revisar PostgreSQL, permisos del PEM y clave activa. No regenerar la identidad. Los workers recuperan pendientes de PostgreSQL. Para detener, usar dc stop backend. SIGTERM deja de admitir trabajo y espera operaciones activas hasta 45 segundos. Docker concede 55 segundos.

## Respaldo

Usar una tarea diaria del sistema con bloqueo contra solapamiento y alertas por salida distinta de cero o falta de copia reciente. Preparar dos destinos privados independientes en almacenamiento externo montado por el operador, con autenticación y cifrado del transporte. Verificar el montaje antes de escribir. Generar dos claves distintas de 32 bytes en hexadecimal con openssl rand -hex 32, permisos 0600, bajo /vault fuera de los destinos. Custodiar duplicados de esas claves por separado y fuera del servidor. La pérdida de una impide recuperar su contenido.

```bash
ops=infrastructure/production/recovery.mjs
mountpoint -q /mnt/db && node "$ops" backup "$(dc ps -q postgres)" /mnt/db /vault/db.key 30
mountpoint -q /mnt/identity && node "$ops" identity /etc/checador/production.env /etc/checador/keys/signing.pem /mnt/identity /vault/identity.key
```

El primer comando toma pg_dump -Fc consistente de toda la base, incluidos Drizzle, sesiones, suscripciones Push, colas, eventos, checkpoints y versiones. El segundo protege configuración y clave activa. Si está habilitado Web Push, añadir como último argumento de identity la ruta privada VAPID del host. Al recuperar se guarda como vapid.key y debe montarse en la ruta configurada antes de activar Push. Las copias anteriores sin VAPID siguen siendo legibles y requieren recuperar esa clave por separado. Repetirlo antes y después de rotaciones o cambios, conservando la correspondencia con las copias de datos. Registrar fuera del servidor la cabecera, versión de imagen, fecha, hashes y resultado JSON de cada ejecución. El respaldo no incluye roles globales ni certificados de Caddy. Conservar también la versión del repositorio con init.sql y Compose.

AES-256-GCM con IV aleatorio de 12 bytes y etiqueta final de 16 bytes autentica cada archivo y su tipo. Se comprueba SHA-256 del cifrado tras transferir y al recuperar. Guardar el .sha256 junto al .gcm. Sólo tras una copia correcta se retiran pares de respaldo de base del directorio dedicado con antigüedad superior al argumento en días según mtime. Cero desactiva retención automática. Identidades sin caducidad automática. No se purga la base. El script procesa en memoria hasta 512 MiB de dump comprimido, prever varias veces ese espacio en RAM y migrar a procesamiento por flujo antes de alcanzar el límite.

## Restauración aislada

En un host privado con Docker, imagen postgres:18-alpine disponible y directorio de recuperación inexistente, usar archivos de confianza y sus hashes. Mantener desconectada la red externa y no iniciar Compose ni workers.

```bash
node "$ops" restore /mnt/db/ARCHIVO.gcm /vault/db.key
node "$ops" recover-identity /mnt/identity/ARCHIVO.gcm /vault/identity.key /seguro/recuperado
docker exec CONTENEDOR psql -U postgres -d checador -c 'select * from chain_head'
docker stop CONTENEDOR
```

Sustituir ARCHIVO y CONTENEDOR por los nombres registrados. Cada restauración crea otro clúster sin red ni puertos, roles de grupo y login HTTP deshabilitado. pg_restore se ejecuta en una sola transacción. La autenticación local de ese laboratorio es trust. Incluso si falla, detener el contenedor indicado. Nunca conectarlo a una red ni usarlo en producción. Proteger production.env, signing.pem y, cuando exista, vapid.key recuperados. Comparar instalación, cabecera, eventos, checkpoints, claves y últimas tareas con referencias externas. En ensayos con claves sintéticas se puede comprobar la firma del siguiente evento únicamente sobre una copia descartable.

**Una copia atrasada puede originar una cadena divergente.** Antes de cualquier recuperación real aislar al escritor previo, localizar eventos y mensajes posteriores, reconciliar con evidencia externa y elegir una única cabecera autorizada. Si faltan eventos, detener y escalar. No inventar eventos ni reiniciar automáticamente. Preparar un clúster limpio con autenticación fuerte y roles equivalentes, restaurar el dump autenticado con pg_restore, restituir el login restringido y verificar la clave activa y las credenciales. Revisar sesiones y pendientes para evitar reenvíos. Autorizar explícitamente un único escritor antes de reabrir tráfico.

## Rotación y renovación

Detener el backend, respaldar y generar otro par en rutas nuevas con el procedimiento inicial. Actualizar KEY_FILE, conservar la clave anterior cifrada y ejecutar `dc run --rm tools node dist/cli/rotate-signing-key.js --private-key-path /run/signing.pem --reason "Rotación programada"`. Verificar el identificador, recrear backend y comprobar readiness. No volver a firmar eventos. Si falla, consultar el estado de la clave activa antes de continuar.

Para PostgreSQL, cambiar las contraseñas interactivamente con `dc exec postgres psql -U postgres -d checador` y `\password checador_http` o `\password postgres`. Cambiar el archivo por sí solo no modifica roles existentes. Una nueva SESSION_SECRET invalida cookies anteriores. Actualizar el archivo protegido, recrear contenedores afectados, comprobar salud, retirar credenciales anteriores y renovar el respaldo de identidad.


## Fase 12 · Web Push

[Configuración, suscripciones y recordatorios](PUSH.md). Desactivado por defecto.
