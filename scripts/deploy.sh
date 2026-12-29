#!/usr/bin/env bash
# Bezpieczne wdrożenie na serwerze: ./scripts/deploy.sh
#
#  1. sprawdza, czy działająca aplikacja nie trzyma kont w plikach kontenera (zniknęłyby),
#  2. robi kopię całej bazy do backups/ i próbnie ją odczytuje; bez kopii wdrożenie się nie zaczyna,
#  3. pobiera kod i buduje nowy obraz, podczas gdy stara wersja nadal działa,
#  4. uruchamia nową wersję; gdy nie wstanie, przywraca poprzednią,
#  5. porównuje liczbę kont, kart, talii itd. sprzed i po wdrożeniu.
#
# Nigdy nie używaj `docker compose down -v` ani `docker volume rm`: usuwają bazę z danymi graczy.
set -euo pipefail

KEEP_BACKUPS=10
START_TIMEOUT=${START_TIMEOUT:-180} # sekund na start nowej wersji
TABLES="users user_collections user_catalogs user_decks user_wishlists user_messages"

say() { printf '\n==> %s\n' "$*"; }
die() { printf '\nBŁĄD: %s\n' "$*" >&2; exit 1; }

# Zapytanie do bazy w kontenerze (nazwa bazy i użytkownika z jego środowiska, treść ze standardowego wejścia)
db_query() { docker compose exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -At -F " "'; }

# „tabela liczba_wierszy liczba_sztuk”, po jednej w wierszu
counts() {
  local t sql=""
  for t in $TABLES; do
    sql+="SELECT '$t', COUNT(*), 0 FROM $t;"
  done
  sql+="SELECT 'sztuki_kart', COALESCE(SUM(COALESCE(quantity,1) + COALESCE(quantity_foil,0)),0), 0 FROM user_collections;"
  printf '%s\n' "$sql" | db_query | awk '{print $1, $2}'
}

app_ready() {
  docker compose exec -T app bun -e \
    "fetch('http://127.0.0.1:3000/api/version').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" >/dev/null 2>&1
}

wait_for_app() {
  local end=$((SECONDS + START_TIMEOUT))
  while [ $SECONDS -lt $end ]; do
    app_ready && return 0
    sleep 2
  done
  return 1
}

main() {
  cd "$(dirname "$0")/.."
  [ -f .env ] || die "brak pliku .env w $(pwd)"
  docker compose config -q || die "nieprawidłowa konfiguracja docker compose"
  [ -n "$(docker compose ps -q --status running db)" ] || die "baza danych nie działa. Najpierw sprawdź: docker compose logs db"

  say "Sprawdzam, gdzie są dane graczy"
  local app_id
  app_id=$(docker compose ps -aq app)
  if [ -n "$app_id" ]; then
    # users.json powstaje tylko wtedy, gdy aplikacja działa bez bazy
    if docker cp "$app_id:/app/data/users.json" - >/dev/null 2>&1; then
      die "aplikacja zapisywała konta w plikach kontenera (/app/data), a wdrożenie by je usunęło.
Skopiuj je najpierw: docker cp $app_id:/app/data ./data-z-kontenera"
    fi
  fi
  local before
  before=$(counts) || die "nie udało się odczytać danych z bazy"
  echo "$before"

  say "Robię kopię bazy"
  mkdir -p backups && chmod 700 backups
  local file="backups/przed-wdrozeniem-$(date +%Y%m%d-%H%M%S).dump"
  (umask 077; docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$file.tmp") || { rm -f "$file.tmp"; die "kopia bazy się nie udała, nic nie zmieniłem"; }
  # Odczyt całej kopii: wykrywa plik ucięty lub uszkodzony
  docker compose exec -T db sh -c 'pg_restore -f /dev/null' < "$file.tmp" || die "kopia bazy jest uszkodzona ($file.tmp), nic nie zmieniłem"
  mv "$file.tmp" "$file"
  echo "Kopia: $file ($(du -h "$file" | cut -f1))"
  ls -1t backups/przed-wdrozeniem-*.dump | tail -n +$((KEEP_BACKUPS + 1)) | while read -r old; do rm -f -- "$old"; done

  say "Pobieram i buduję nową wersję (stara nadal działa)"
  # Obraz działającej aplikacji zachowujemy pod drugą nazwą, żeby było do czego wrócić.
  # Nazwę bierzemy z kontenera: `docker compose config --images app` wypisuje też obraz bazy.
  local image="" previous=""
  if [ -n "$app_id" ]; then
    image=$(docker inspect -f '{{.Config.Image}}' "$app_id")
    previous="${image%%:*}-previous"
    docker tag "$(docker inspect -f '{{.Image}}' "$app_id")" "$previous"
  fi
  git pull --ff-only
  docker compose build app

  say "Uruchamiam nową wersję"
  docker compose up -d
  if ! wait_for_app; then
    docker compose logs --tail 40 app >&2 || true
    [ -n "$previous" ] || die "nowa wersja nie wstała"
    say "Nowa wersja nie wstała, przywracam poprzednią"
    docker tag "$previous" "$image"
    # --no-deps: wycofanie dotyczy tylko aplikacji, kontenera bazy nie ruszamy
    docker compose up -d --no-build --no-deps app
    wait_for_app || die "poprzednia wersja też nie wstała. Baza jest nienaruszona, kopia: $file"
    die "wdrożenie wycofane, działa poprzednia wersja. Dane graczy są na miejscu, kopia: $file"
  fi

  say "Porównuję dane przed i po"
  local after name was now lost=0
  after=$(counts)
  while read -r name was; do
    now=$(awk -v n="$name" '$1 == n {print $2}' <<< "$after")
    printf '%-18s %10s -> %s\n' "$name" "$was" "$now"
    [ "${now:-0}" -ge "$was" ] || lost=1
  done <<< "$before"
  if [ $lost -eq 1 ]; then
    echo
    echo "UWAGA: czegoś jest mniej niż przed wdrożeniem. Pojedyncze sztuki mogli w tym czasie usunąć sami gracze."
    echo "Przy większej różnicy nie wdrażaj niczego więcej. Kopia sprzed wdrożenia: $file"
    exit 2
  fi
  say "Gotowe. Kopia sprzed wdrożenia: $file"
}

# Całość w funkcji: git pull może podmienić ten plik w trakcie działania
main "$@"
exit
