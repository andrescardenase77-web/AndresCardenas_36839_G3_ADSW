-- ==============================================================================
-- SIC - Sistema de Inscripción a Cursos (CEPEIGE)
-- Datos semilla opcionales para pruebas de Sprint 1 (CU-01)
-- Ejecutar DESPUÉS de `schema.sql` en Supabase / PostgreSQL.
-- Todas las contraseñas están derivadas con `crypto.scrypt` + sal individual (RNF-15)
-- y cumplen FMT-02 (8-64 chars, mayúscula, minúscula, número y carácter especial).
--
-- Credenciales de prueba (solo entorno académico/desarrollo):
--   1. tics@cepeige.org         -> Tics#2026  (Jefe TICS)
--   2. academica@cepeige.org    -> Acad#2026  (Jefa Académica)
--   3. financiero@cepeige.org   -> Fina#2026  (Jefe Financiero)
--   4. director@cepeige.org     -> Dire#2026  (Director)
--   5. participante@cepeige.org -> Part#2026  (Participante)
--   6. temporal@cepeige.org     -> Temp#2026  (Participante - contrasena_temporal = TRUE, prueba CA-04)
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
