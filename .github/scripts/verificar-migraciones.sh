#!/usr/bin/env bash
# Revisa las migraciones que trae un PR antes de que lleguen al CD.
#
# `supabase db push` aplica cada migración una sola vez y en orden de fecha:
#   - Una migración nueva con fecha anterior a la última de la rama base se
#     rechaza en el despliegue ("Found local migration files to be inserted
#     before the last migration on remote database").
#   - Editar o borrar una migración que ya está en la rama base no cambia la
#     base remota: ya se aplicó. El cambio va en una migración nueva.
#
# Variables: RAMA_BASE (develop o main).
set -uo pipefail

DIR=supabase/migrations
: "${RAMA_BASE:?Falta RAMA_BASE}"

if ! git fetch --no-tags --depth=1 origin "$RAMA_BASE" >/dev/null 2>&1; then
  echo "::error::No se pudo leer la rama $RAMA_BASE."
  exit 1
fi
base=$(git rev-parse FETCH_HEAD)

# Fecha de la última migración que ya está en la rama base.
ultima=$(git ls-tree --name-only "$base" "$DIR/" | xargs -r -n1 basename | grep -E '^[0-9]{14}_' | sort | tail -1 | cut -c1-14)

cambios=$(git diff --name-status -M "$base" HEAD -- "$DIR")
if [ -z "$cambios" ]; then
  echo "El PR no cambia migraciones."
  exit 0
fi

errores=0
error() {
  echo "::error file=$1::$2"
  errores=$((errores + 1))
}

while IFS=$'\t' read -r estado ruta ruta_nueva; do
  case "$estado" in
    A) nueva="$ruta" ;;
    R*)
      echo "::warning file=$ruta_nueva::Se renombró $(basename "$ruta"). Solo es seguro si esa migración nunca llegó a aplicarse en Supabase."
      nueva="$ruta_nueva"
      ;;
    M)
      error "$ruta" "$(basename "$ruta") ya está en $RAMA_BASE y Supabase ya la aplicó: no se edita. Haz el cambio en una migración nueva."
      continue
      ;;
    D)
      error "$ruta" "Se borró $(basename "$ruta"), que ya está en $RAMA_BASE. Para deshacer algo, escribe una migración nueva que lo revierta."
      continue
      ;;
    *) continue ;;
  esac

  nombre=$(basename "$nueva")
  if ! [[ "$nombre" =~ ^[0-9]{14}_[a-z0-9_]+\.sql$ ]]; then
    error "$nueva" "$nombre no sigue el formato AAAAMMDDHHMMSS_descripcion.sql (minúsculas y guiones bajos)."
    continue
  fi

  fecha=${nombre:0:14}
  if [ -n "$ultima" ] && [[ ! "$fecha" > "$ultima" ]]; then
    error "$nueva" "$nombre tiene fecha anterior a la última migración de $RAMA_BASE ($ultima). El CD la rechazaría: renómbrala con una fecha posterior, por ejemplo $(date -u +%Y%m%d%H%M%S)_${nombre:15}."
    continue
  fi
  echo "✔ $nombre"
done <<< "$cambios"

if [ "$errores" -gt 0 ]; then
  echo "::error::Hay $errores problema(s) con las migraciones del PR."
  exit 1
fi
echo "Migraciones en orden."
