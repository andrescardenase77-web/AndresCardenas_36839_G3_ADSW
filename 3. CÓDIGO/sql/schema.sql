-- ==============================================================================
-- SIC - Sistema de Inscripción a Cursos (CEPEIGE)
-- Esquema SQL compartido para Sprint 1 (CU-01) y Sprint 2 (CU-03)
-- Motor: PostgreSQL 15+ (Supabase)
-- Trazabilidad: RNF-08 (Integridad referencial), RNF-09 (Unicidad),
--               RNF-11 (Auditoría), RNF-15 (Protección de contraseñas),
--               FMT-01, FMT-02, FMT-03, FMT-05
-- Script idempotente (CREATE TABLE IF NOT EXISTS)
-- ==============================================================================

-- ------------------------------------------------------------------------------
-- 1. Tabla: usuarios (CU-01 - Autenticación y control de acceso)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS usuarios (
    id                  SERIAL PRIMARY KEY,
    correo              VARCHAR(150) NOT NULL UNIQUE,
    contrasena_hash     TEXT NOT NULL,
    perfil              VARCHAR(60),
    estado              VARCHAR(20) NOT NULL DEFAULT 'Activo',
    intentos_fallidos   INTEGER NOT NULL DEFAULT 0,
    bloqueado_hasta     TIMESTAMPTZ NULL,
    contrasena_temporal BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_usuarios_correo_minusculas CHECK (correo = LOWER(correo)),
    CONSTRAINT chk_usuarios_estado CHECK (estado IN ('Activo', 'Inactivo')),
    CONSTRAINT chk_usuarios_intentos_no_negativos CHECK (intentos_fallidos >= 0)
);

-- ------------------------------------------------------------------------------
-- 2. Tabla: sesiones (CU-01 - Sesiones autenticadas y restringidas)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sesiones (
    id_sesion                   VARCHAR(64) PRIMARY KEY,
    usuario_correo              VARCHAR(150) NOT NULL,
    perfil                      VARCHAR(60) NOT NULL,
    permisos                    JSONB NOT NULL DEFAULT '[]'::jsonb,
    restringida_cambio_password BOOLEAN NOT NULL DEFAULT FALSE,
    fecha_inicio                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    activa                      BOOLEAN NOT NULL DEFAULT TRUE,

    CONSTRAINT fk_sesiones_usuario
        FOREIGN KEY (usuario_correo)
        REFERENCES usuarios (correo)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_sesiones_usuario_correo
    ON sesiones (usuario_correo);

CREATE INDEX IF NOT EXISTS idx_sesiones_activa
    ON sesiones (activa)
    WHERE activa = TRUE;

-- ------------------------------------------------------------------------------
-- 3. Tabla: tokens_recuperacion (CU-01 - RF-27 Recuperar contraseña)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS tokens_recuperacion (
    valor            VARCHAR(128) PRIMARY KEY,
    usuario_correo   VARCHAR(150) NOT NULL,
    fecha_expiracion TIMESTAMPTZ NOT NULL,
    usado            BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_tokens_usuario
        FOREIGN KEY (usuario_correo)
        REFERENCES usuarios (correo)
        ON UPDATE CASCADE
        ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_tokens_usuario_correo
    ON tokens_recuperacion (usuario_correo);

-- ------------------------------------------------------------------------------
-- 4. Tabla: docentes (CU-03 - Sprint 2 Gestión de docentes, FMT-05)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS docentes (
    numero_identificacion VARCHAR(20) PRIMARY KEY,
    tipo_identificacion   VARCHAR(20) NOT NULL,
    nombres               VARCHAR(100) NOT NULL,
    apellidos             VARCHAR(100) NOT NULL,
    correo                VARCHAR(150) NOT NULL UNIQUE,
    telefono              VARCHAR(20),
    area_conocimiento     VARCHAR(120) NOT NULL,
    estado                VARCHAR(20) NOT NULL DEFAULT 'Activo',
    creado_en             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en        TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_docentes_tipo_id CHECK (tipo_identificacion IN ('Cedula', 'Pasaporte')),
    CONSTRAINT chk_docentes_correo_minusculas CHECK (correo = LOWER(correo)),
    CONSTRAINT chk_docentes_estado CHECK (estado IN ('Activo', 'Inactivo'))
);

-- ------------------------------------------------------------------------------
-- 5. Tabla: asignaciones_docente (CU-03 - Sprint 2 Asignación a cursos)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS asignaciones_docente (
    id                     SERIAL PRIMARY KEY,
    docente_identificacion VARCHAR(20) NOT NULL,
    curso                  VARCHAR(150) NOT NULL,
    fecha_asignacion       DATE NOT NULL DEFAULT CURRENT_DATE,
    estado                 VARCHAR(20) NOT NULL,

    CONSTRAINT chk_asignaciones_estado CHECK (estado IN ('EnEjecucion', 'Programado', 'Finalizado')),
    CONSTRAINT fk_asignaciones_docente
        FOREIGN KEY (docente_identificacion)
        REFERENCES docentes (numero_identificacion)
        ON UPDATE CASCADE
        ON DELETE RESTRICT
);

CREATE INDEX IF NOT EXISTS idx_asignaciones_docente_id
    ON asignaciones_docente (docente_identificacion);

-- ------------------------------------------------------------------------------
-- 6. Tabla: auditoria_eventos (RNF-11 - Registro inmutable de eventos)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS auditoria_eventos (
    id                  BIGSERIAL PRIMARY KEY,
    usuario_responsable VARCHAR(150) NOT NULL,
    accion              VARCHAR(80) NOT NULL,
    entidad             VARCHAR(60) NOT NULL,
    registro_id         VARCHAR(120),
    valor_anterior      JSONB,
    valor_nuevo         JSONB,
    resultado           VARCHAR(20) NOT NULL,
    detalle             TEXT,
    fecha_hora          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_auditoria_resultado CHECK (resultado IN ('Exito', 'Fallido', 'Bloqueado', 'Error'))
);

CREATE INDEX IF NOT EXISTS idx_auditoria_usuario_fecha
    ON auditoria_eventos (usuario_responsable, fecha_hora DESC);

CREATE INDEX IF NOT EXISTS idx_auditoria_entidad_accion
    ON auditoria_eventos (entidad, accion);
