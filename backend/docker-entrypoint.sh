#!/bin/sh
# Starts as root only long enough to make the uploads volume writable by the app's user, then runs the app as that user.
# A named volume created before the image chowned its folder stays root-owned, and every upload then fails with EACCES.
# The check is one stat call, so after the first fix this costs nothing.
set -e
mkdir -p /app/uploads
if [ "$(stat -c %U /app/uploads)" != "node" ]; then
  chown -R node:node /app/uploads
fi

# Database migrations run here, before the server starts. The server still starts if they fail, and the log says so loudly.
# Postgres may still be starting when this container is, so the migrate is retried for about 30 seconds.
PRISMA=/opt/prisma-cli/node_modules/.bin/prisma
export CHECKPOINT_DISABLE=1 PRISMA_HIDE_UPDATE_MESSAGE=1
if [ -x "$PRISMA" ]; then
  ok=0
  for attempt in 1 2 3 4 5 6 7 8 9 10; do
    if (cd /app && timeout 300 su-exec node "$PRISMA" migrate deploy); then ok=1; break; fi
    sleep 3
  done
  if [ "$ok" = 1 ]; then
    echo "exomusica: database migrations are up to date."
  else
    echo "exomusica: MIGRATE FAILED. The server starts anyway. Read the error above, then run the migrations by hand." >&2
  fi
else
  echo "exomusica: Prisma CLI missing from the image; migrations were not run." >&2
fi

exec su-exec node "$@"
