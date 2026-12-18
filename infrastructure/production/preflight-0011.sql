-- Solo para instalaciones en 0009 o 0010, con los escritores detenidos.
BEGIN READ ONLY;
SELECT 'inbox' AS origen, state::text AS estado, count(*) AS bloqueos
FROM whatsapp_inbox WHERE state <> 'COMPLETED' GROUP BY state
UNION ALL
SELECT 'outbox', state::text, count(*) FROM whatsapp_outbox
WHERE state IN ('PENDING','RUNNING') GROUP BY state
UNION ALL
SELECT kind, state::text, count(*) FROM jobs WHERE kind LIKE 'WHATSAPP%' GROUP BY kind,state;
COMMIT;
