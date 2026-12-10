#!/usr/bin/env bash
# Falla si un PR borra pruebas que ya están en la rama base.
#
# El CI solo ejecuta las pruebas que hay: si un cambio quita una función y
# también sus pruebas, todo sale en verde. Así se perdió el correo de
# escalamiento en el #107. Si el borrado es a propósito, ponle al PR la
# etiqueta "borra-pruebas".
#
# Variables: RAMA_BASE (develop o main). BASE_SHA y NUEVO_SHA sirven para probar
# el script a mano. PERMITIDO=true cuando el PR tiene la etiqueta.
set -uo pipefail

base=${BASE_SHA:-}
nuevo=${NUEVO_SHA:-HEAD}
if [ -z "$base" ]; then
  : "${RAMA_BASE:?Falta RAMA_BASE}"
  if ! git fetch --no-tags --depth=1 origin "$RAMA_BASE" >/dev/null 2>&1; then
    echo "::error::No se pudo leer la rama $RAMA_BASE."
    exit 1
  fi
  base=$(git rev-parse FETCH_HEAD)
fi

# Nombre de cada prueba: Deno.test('...'), test('...') o it('...').
nombres() {
  git grep -h -E "^[[:space:]]*(Deno\.test|test|it)\([\"'\`]" "$1" -- '*_test.ts' '*.test.ts' '*.test.tsx' '*.spec.ts' |
    sed -E "s/^[[:space:]]*(Deno\.test|test|it)\([\"'\`]//; s/[\"'\`][[:space:]]*,.*$//" |
    sort -u
}

# Archivos de pruebas de la base de datos (pgTAP).
sql() {
  git ls-tree -r --name-only "$1" -- supabase/tests | grep '\.sql$' | sort
}

borradas=$(comm -23 <(nombres "$base") <(nombres "$nuevo"))
sql_borrados=$(comm -23 <(sql "$base") <(sql "$nuevo"))

if [ -z "$borradas$sql_borrados" ]; then
  echo "El PR no borra pruebas."
  exit 0
fi

echo "Pruebas que están en la rama base y ya no aparecen:"
[ -n "$borradas" ] && sed 's/^/  - /' <<< "$borradas"
[ -n "$sql_borrados" ] && sed 's/^/  - /' <<< "$sql_borrados"

if [ "${PERMITIDO:-false}" = "true" ]; then
  echo "::warning::El PR borra pruebas; se permite por la etiqueta borra-pruebas."
  exit 0
fi

echo "::error::El PR borra o renombra pruebas. Revisa que no se haya quitado una función. Si es a propósito, agrega la etiqueta borra-pruebas al PR."
exit 1
