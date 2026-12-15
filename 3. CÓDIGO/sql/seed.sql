-- ==============================================================================
-- SIC - Sistema de Inscripción a Cursos (CEPEIGE)
-- Datos semilla opcionales e idempotentes para Sprint 1 (CU-01) y Sprint 2 (CU-03)
-- Ejecutar DESPUÉS de `schema.sql` en Supabase / PostgreSQL.
-- Todas las contraseñas están derivadas con `crypto.scrypt` + sal individual (RNF-15)
-- y cumplen FMT-02 (8-64 chars, mayúscula, minúscula, número y carácter especial).
--
-- Credenciales de prueba (solo entorno académico/desarrollo):
--   1. g3sicadsw@gmail.com      -> Tics#2026  (Jefe TICS)
--   2. academica@cepeige.org    -> Acad#2026  (Jefa Académica)
--   3. financiero@cepeige.org   -> Fina#2026  (Jefe Financiero)
--   4. director@cepeige.org     -> Dire#2026  (Director)
--   5. participante@cepeige.org -> Part#2026  (Participante)
--   6. temporal@cepeige.org     -> Temp#2026  (Participante - contrasena_temporal = TRUE, prueba CA-04)
--
-- Docentes de prueba (CU-03 / RF-33 — SCRUM-15 / SCRUM-53):
--   1. 1710034065 (María Fernanda Paredes Villalba) -> Activo, solo asignación Finalizado (CA-01 y CA-03)
--   2. 0926687856 (Carlos Andrés Mendoza Cruz)      -> Activo, asignaciones EnEjecucion y Programado (CA-02)
--   3. 1713175071 (Sofía Elena Almeida Torres)      -> Activo, sin asignaciones (CA-01 / cancelación CA-03)
-- ==============================================================================

INSERT INTO usuarios (
    correo,
    contrasena_hash,
    perfil,
    estado,
    intentos_fallidos,
    bloqueado_hasta,
    contrasena_temporal
)
VALUES
    (
        'tics@cepeige.org',
        'scrypt$66570d9d057962f42ddf843c450c1679$a342bb5c4c5a669aaecba4511078bf30d94cabdb7cfc3d994fb4dc68fca2f88365d775e9fef8281503e44c1c67b204dac791787ee939ef5a8429fccaeb9184c6',
        'Jefe TICS',
        'Activo',
        0,
        NULL,
        FALSE
    ),
    (
        'academica@cepeige.org',
        'scrypt$7a26e0948daa2b6decfc3aadae1ccf6d$a9062af9267e4447bd3d16ca509af97a595b81184332eb0c8309d6d01eec9398367932515a415f6da1d4f10f237445a9fbc2102f14265664be69c471df857069',
        'Jefa Académica',
        'Activo',
        0,
        NULL,
        FALSE
    ),
    (
        'financiero@cepeige.org',
        'scrypt$1e894a3f839ed1a413d4637c61513099$05bb90ed57a5d6f9059043d9909d815400f9d4e772f40c550c59b4d0e8e019a0b58de2bb0a339e087b2ec8c35a4f390e6cabdd4d9baebfa81422233942371428',
        'Jefe Financiero',
        'Activo',
        0,
        NULL,
        FALSE
    ),
    (
        'director@cepeige.org',
        'scrypt$a9077f99685eb9bd8ebc41804c00a05f$6e6ad7faeb152805711eec7ae26a9326e965851a1677a8639c63619353fb3ac776d8dc64595436f294978e7d305562d71e8a2d0e4a255a8ba0f75b0ec7ea412a',
        'Director',
        'Activo',
        0,
        NULL,
        FALSE
    ),
    (
        'participante@cepeige.org',
        'scrypt$131ae5875f0740bc5dd1e2a4f8e2315e$ad9cc9e5b6e46d9feb76606c997438b6bd18e5990a2154977c810468b23b7870325e40c3d38ab4b3adca1d76eba19e93db05605fab806183fb1aa7aa9b64cecb',
        'Participante',
        'Activo',
        0,
        NULL,
        FALSE
    ),
    (
        'temporal@cepeige.org',
        'scrypt$0831fac136cc4a4518e65053656331ad$42c85926ae06e07e1d40de6e3bc986687c855a7a9cbb71ff739f37a0b7fdd2ac5a2e720c467cfb4ff2bbb93f1e5fbf90b9c24bef974fe43610e051f71c4bcb3c',
        'Participante',
        'Activo',
        0,
        NULL,
        TRUE
    )
ON CONFLICT (correo) DO NOTHING;

-- ------------------------------------------------------------------------------
-- 2. Docentes de prueba (CU-03 - Sprint 2: RF-06, RF-07, RF-32 y RF-33)
-- Cédulas ecuatorianas válidas (Módulo 10, FMT-05) y correos en minúsculas (FMT-03).
-- Inserción idempotente (ON CONFLICT DO NOTHING).
-- ------------------------------------------------------------------------------
INSERT INTO docentes (
    numero_identificacion,
    tipo_identificacion,
    nombres,
    apellidos,
    correo,
    telefono,
    area_conocimiento,
    estado
)
VALUES
    (
        '1710034065',
        'Cedula',
        'María Fernanda',
        'Paredes Villalba',
        'maria.paredes@cepeige.org',
        '+593991234567',
        'Sistemas de Información Geográfica (SIG)',
        'Activo'
    ),
    (
        '0926687856',
        'Cedula',
        'Carlos Andrés',
        'Mendoza Cruz',
        'carlos.mendoza@cepeige.org',
        '+593987654321',
        'Cartografía Digital y Análisis Espacial',
        'Activo'
    ),
    (
        '1713175071',
        'Cedula',
        'Sofía Elena',
        'Almeida Torres',
        'sofia.almeida@cepeige.org',
        '+593994567890',
        'Teledetección y Gestión de Riesgos',
        'Activo'
    )
ON CONFLICT DO NOTHING;

-- ------------------------------------------------------------------------------
-- 3. Asignaciones de docentes a cursos (CU-03 / RF-33 — CA-01, CA-02 y CA-03)
-- Inserción idempotente (evita duplicados al reejecutar seed.sql en Supabase):
--   - 1710034065: solo curso Finalizado -> habilitada para baja lógica (CA-01 / CA-03)
--   - 0926687856: cursos EnEjecucion y Programado (+ 1 Finalizado) -> bloqueada (CA-02)
--   - 1713175071: sin asignaciones -> habilitada para baja lógica o cancelación (CA-01 / CA-03)
-- ------------------------------------------------------------------------------
INSERT INTO asignaciones_docente (
    docente_identificacion,
    curso,
    fecha_asignacion,
    estado
)
SELECT
    v.docente_identificacion,
    v.curso,
    v.fecha_asignacion,
    v.estado
FROM (
    VALUES
        (
            '1710034065',
            'Introducción a Sistemas de Información Geográfica (QGIS 2025)',
            DATE '2025-05-12',
            'Finalizado'
        ),
        (
            '0926687856',
            'SIG Avanzado para Gestión de Riesgos Territoriales',
            DATE '2026-11-01',
            'EnEjecucion'
        ),
        (
            '0926687856',
            'Cartografía Temática y Análisis Espacial 2027',
            DATE '2027-01-15',
            'Programado'
        ),
        (
            '0926687856',
            'Fundamentos de Geomática 2024',
            DATE '2024-04-10',
            'Finalizado'
        )
) AS v(docente_identificacion, curso, fecha_asignacion, estado)
WHERE EXISTS (
    SELECT 1
    FROM docentes d
    WHERE d.numero_identificacion = v.docente_identificacion
)
  AND NOT EXISTS (
    SELECT 1
    FROM asignaciones_docente a
    WHERE a.docente_identificacion = v.docente_identificacion
      AND a.curso = v.curso
);
