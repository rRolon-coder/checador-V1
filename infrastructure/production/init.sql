\getenv pw HTTP_PASSWORD
CREATE ROLE checador_runtime NOLOGIN;
CREATE ROLE checador_http LOGIN NOINHERIT PASSWORD :'pw';
GRANT checador_runtime TO checador_http;
