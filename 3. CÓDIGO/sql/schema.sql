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

-- ------------------------------------------------------------------------------
-- 7. Tabla: cursos (CU-04 - Sprint 3 Gestión de cursos, RF-08..RF-14, FMT-04)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS cursos (
    codigo           VARCHAR(30) PRIMARY KEY,
    nombre           VARCHAR(150) NOT NULL,
    descripcion      TEXT NOT NULL,
    contenido        TEXT NOT NULL,
    horas_academicas INTEGER NOT NULL,
    modalidad        VARCHAR(30) NOT NULL,
    tipo             VARCHAR(60) NOT NULL,
    estado           VARCHAR(20) NOT NULL DEFAULT 'Borrador',
    gratuito         BOOLEAN NOT NULL DEFAULT FALSE,
    creado_en        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_cursos_horas_positivas CHECK (horas_academicas > 0),
    CONSTRAINT chk_cursos_modalidad CHECK (modalidad IN ('Presencial', 'Virtual', 'Híbrido')),
    CONSTRAINT chk_cursos_estado CHECK (estado IN ('Borrador', 'Publicado', 'Reprogramado', 'Cancelado', 'Finalizado'))
);

CREATE INDEX IF NOT EXISTS idx_cursos_estado
    ON cursos (estado);

CREATE INDEX IF NOT EXISTS idx_cursos_modalidad_tipo
    ON cursos (modalidad, tipo);

-- ------------------------------------------------------------------------------
-- 8. Tabla: condiciones_curso (CU-04 - Sprint 3 RF-09 Condiciones de inscripción)
-- Relación 1:0..1 con `cursos` (RNF-08, RNF-09, FMT-04)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS condiciones_curso (
    id                      SERIAL PRIMARY KEY,
    curso_codigo            VARCHAR(30) NOT NULL UNIQUE,
    fecha_inicio_inscripcion DATE NOT NULL,
    fecha_fin_inscripcion   DATE NOT NULL,
    fecha_inicio_ejecucion  DATE NOT NULL,
    fecha_fin_ejecucion     DATE NOT NULL,
    cupos                   INTEGER NOT NULL,
    costo                   NUMERIC(10, 2) NOT NULL,
    requisitos              TEXT NOT NULL,
    creado_en               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actualizado_en          TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_condiciones_curso
        FOREIGN KEY (curso_codigo)
        REFERENCES cursos (codigo)
        ON UPDATE CASCADE
        ON DELETE RESTRICT,
    CONSTRAINT chk_condiciones_cupos_positivos CHECK (cupos > 0),
    CONSTRAINT chk_condiciones_costo_no_negativo CHECK (costo >= 0),
    CONSTRAINT chk_condiciones_rango_inscripcion CHECK (fecha_inicio_inscripcion <= fecha_fin_inscripcion),
    CONSTRAINT chk_condiciones_inscripcion_antes_ejecucion CHECK (fecha_fin_inscripcion < fecha_inicio_ejecucion),
    CONSTRAINT chk_condiciones_rango_ejecucion CHECK (fecha_inicio_ejecucion <= fecha_fin_ejecucion)
);

